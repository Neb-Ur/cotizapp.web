import { parseEnv } from "node:util";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const args = process.argv.slice(2);
if (
  args.some(
    (arg) =>
      arg !== "--firestore" && arg !== "--mp-webhook" && arg !== "--mp-hosted" && arg !== "--mp-card",
  )
)
  throw Error(
    "Uso: npm run deploy:local [-- --firestore --mp-webhook --mp-hosted|--mp-card]",
  );
if (
  git("branch", "--show-current") !== "main" ||
  git("status", "--porcelain", "--untracked-files=no")
)
  throw Error("Publica desde main con los cambios guardados en un commit.");
const release = git("rev-parse", "HEAD");
const project = "cotizapp-d71c8";
const cwd = mkdtempSync(join(tmpdir(), "trovio-deploy-"));
const env = {
  ...process.env,
  FIREBASE_PROJECT_ID: project,
  GCLOUD_PROJECT: project,
  GITHUB_SHA: release,
  TROVIO_LOCAL_DEPLOY: "1",
  REQUESTED_MP_CARD: args.includes("--mp-card") ? "true" : "",
  REQUESTED_MP_HOSTED: args.includes("--mp-hosted") ? "true" : "",
  REQUESTED_MP_WEBHOOK: args.includes("--mp-webhook") ? "true" : "",
  PRESERVE_HOSTED_BUNDLES: "false",
  PRODUCTION_URL: "https://trovio.cl",
};
for (const key of Object.keys(env)) {
  if (
    /^(TROVIO_MP_|SQL_|USE_SQL_DATABASE$|REQUESTED_USE_SQL_DATABASE$|DATABASE_URL|TROVIO_PILOT_CODE$|FIREBASE_TOKEN$|GOOGLE_APPLICATION_CREDENTIALS$)/.test(
      key,
    )
  )
    delete env[key];
}
function run(command, ...args) {
  console.log("›", command, ...args);
  execFileSync(command, args, { cwd, env, stdio: "inherit" });
}
try {
  console.log(
    "Publicando",
    release,
    "en",
    project,
    "desde el commit local. Los archivos sin seguimiento no se incluyen.",
  );
  const archive = join(cwd, "source.tar");
  git("archive", "--output", archive, release);
  run("tar", "-xf", archive);
  rmSync(archive);
  for (const folder of ["node_modules", "functions/node_modules"])
    symlinkSync(join(root, folder), join(cwd, folder), "dir");
  execFileSync("firebase", ["projects:list", "--json"], {
    cwd,
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  run("node", "functions/scripts/preserve-storage-config.mjs");
  // Older Firebase CLI versions discover secret bindings before loading .env.
  const { SQL_PROVIDER, TROVIO_MP_WEBHOOK_ENABLED, TROVIO_RESEND_ENABLED } = parseEnv(
    readFileSync(join(cwd, "functions/.env"), "utf8"),
  );
  if (!["neon", "cloudsql"].includes(SQL_PROVIDER))
    throw Error("SQL_PROVIDER_INVALID");
  env.SQL_PROVIDER = SQL_PROVIDER;
  env.TROVIO_RESEND_ENABLED = TROVIO_RESEND_ENABLED || "false";
  if (TROVIO_MP_WEBHOOK_ENABLED === "true")
    env.TROVIO_MP_WEBHOOK_ENABLED = "true";
  run("npm", "run", "test:scripts");
  run("npm", "run", "build");
  run("npm", "run", "test:ssr");
  // firebase.json builds Functions and applies hash-checked SQL migrations before upload.
  run(
    "npm",
    "exec",
    "--yes",
    "--package=firebase-tools@15.32.1",
    "--",
    "firebase",
    "deploy",
    "--only",
    args.includes("--firestore")
      ? "functions,hosting,firestore:rules"
      : "functions,hosting",
    "--project",
    project,
    "--non-interactive",
  );
  run("node", "functions/scripts/migrate-auto-catalog.mjs", "--prune-legacy");
  run("node", "scripts/smoke-production.mjs");
  console.log("Producción verificada", release);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
