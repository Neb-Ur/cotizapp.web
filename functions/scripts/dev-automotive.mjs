import pg from "pg";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import { AutoService } from "../lib/automotive/service.js";
import { createAutoApp } from "../lib/automotive/http.js";
import { publicPages } from "../lib/automotive/pages.js";
const file = process.env.AUTO_VALIDATION_ENV || "tmp/automotive/validation.env";
process.loadEnvFile(file);
if (!/^rfc-auto-validation-/.test(process.env.NEON_BRANCH || ""))
  throw new Error("LOCAL_API_REQUIRES_VALIDATION_BRANCH");
if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099")
  throw new Error("LOCAL_API_REQUIRES_AUTH_EMULATOR");
const options = neonPoolOptions(process.env.DATABASE_URL);
if (
  !process.env.AUTO_VALIDATION_HOST ||
  options.host !== process.env.AUTO_VALIDATION_HOST
)
  throw new Error("VALIDATION_DATABASE_HOST_MISMATCH");
const pool = new pg.Pool({ ...options, max: 4 });
const auth = getAuth(
  getApps()[0] || initializeApp({ projectId: "cotizapp-d71c8" }),
);
const fakeObjects = new Map();
const { S3Client, PutObjectCommand, DeleteObjectCommand } =
  await import("@aws-sdk/client-s3");
Object.assign(process.env, {
  IMAGE_STORAGE_PROVIDER: "r2",
  R2_ACCOUNT_ID: "a".repeat(32),
  R2_BUCKET: "trovio-validation",
  R2_PUBLIC_BASE_URL: "https://images.trovio-validation.test",
  FINDI_R2_ACCESS_KEY_ID: "local-only",
  FINDI_R2_SECRET_ACCESS_KEY: "local-only",
});
S3Client.prototype.send = async function (command) {
  if (command instanceof PutObjectCommand)
    fakeObjects.set(command.input.Key, Buffer.from(command.input.Body));
  else if (command instanceof DeleteObjectCommand)
    fakeObjects.delete(command.input.Key);
  else throw new Error("UNEXPECTED_LOCAL_STORAGE_OPERATION");
  return {};
};
const service = new AutoService(pool);
const app = createAutoApp(service, (token) => auth.verifyIdToken(token, true));
app.get("/validation-media/*", (req, res) => {
  const image = fakeObjects.get(req.params[0]);
  if (!image) return res.status(404).end();
  res.type("image/webp").send(image);
});
app.use(publicPages(service));
const server = app.listen(5011, "127.0.0.1", () =>
  console.log(
    "Local automotive API on http://127.0.0.1:5011 (isolated validation branch + Auth emulator)",
  ),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () =>
    server.close(() => void pool.end().then(() => process.exit(0))),
  );
