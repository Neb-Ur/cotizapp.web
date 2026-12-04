import { randomBytes } from "node:crypto";
import {
  cloudAuth,
  cloudRequest,
  secretValue,
  projectId,
  requireApply,
} from "./lib/sql-cloud.mjs";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
requireApply();
process.loadEnvFile(".env.local");
const auth = await cloudAuth();
const project = `projects/${projectId}`;
const policy = await cloudRequest(
  auth,
  `https://cloudresourcemanager.googleapis.com/v1/${project}:getIamPolicy`,
  "POST",
  {},
);
const candidates = [
  ...new Set(
    policy.bindings
      .filter((b) => b.role === "roles/cloudfunctions.admin")
      .flatMap((b) => b.members)
      .filter((m) => m.startsWith("serviceAccount:")),
  ),
];
if (candidates.length !== 1) throw new Error("DEPLOYER_IDENTITY_AMBIGUOUS");
const deployer = candidates[0];
const f = await cloudRequest(
  auth,
  `https://cloudfunctions.googleapis.com/v2/${project}/locations/southamerica-west1/functions/api`,
);
const runtime = "serviceAccount:" + f.serviceConfig.serviceAccountEmail;
const runtimeUrl = neonPoolOptions(await secretValue(auth, "DATABASE_URL"));
const owner = neonPoolOptions(process.env.DATABASE_URL_UNPOOLED);
if (
  owner.host.includes("-pooler.") ||
  owner.host !== runtimeUrl.host.replace("-pooler.", ".") ||
  owner.database !== runtimeUrl.database ||
  owner.user === runtimeUrl.user
)
  throw new Error("MIGRATION_TARGET_MISMATCH");
async function ensureSecret(name, generate) {
  const path = `${project}/secrets/${name}`;
  try {
    await cloudRequest(auth, `https://secretmanager.googleapis.com/v1/${path}`);
  } catch (e) {
    if (e.response?.status !== 404) throw e;
    await cloudRequest(
      auth,
      `https://secretmanager.googleapis.com/v1/${project}/secrets?secretId=${name}`,
      "POST",
      { replication: { automatic: {} } },
    );
    await cloudRequest(
      auth,
      `https://secretmanager.googleapis.com/v1/${path}:addVersion`,
      "POST",
      { payload: { data: Buffer.from(generate()).toString("base64") } },
    );
    console.log("Created deployment secret:", name);
  }
  return path;
}
async function grant(name, role, member) {
  const url = `https://secretmanager.googleapis.com/v1/${project}/secrets/${name}`;
  const p = await cloudRequest(auth, url + ":getIamPolicy");
  p.bindings ||= [];
  let binding = p.bindings.find((b) => b.role === role && !b.condition);
  if (!binding) {
    binding = { role, members: [] };
    p.bindings.push(binding);
  }
  if (!binding.members.includes(member)) {
    binding.members.push(member);
    await cloudRequest(auth, url + ":setIamPolicy", "POST", { policy: p });
    console.log("Granted scoped secret permission:", name, role);
  }
}
await ensureSecret("TROVIO_SIGNING_KEY", () =>
  randomBytes(48).toString("base64url"),
);
await ensureSecret(
  "FINDI_NEON_MIGRATION_URL",
  () => process.env.DATABASE_URL_UNPOOLED,
);
for (const name of [
  "DATABASE_URL",
  "FINDI_SQL_PASSWORD",
  "FINDI_NEON_MIGRATION_URL",
  "TROVIO_SIGNING_KEY",
  "FINDI_R2_ACCESS_KEY_ID",
  "FINDI_R2_SECRET_ACCESS_KEY",
])
  await grant(name, "roles/secretmanager.viewer", deployer);
for (const name of ["DATABASE_URL", "FINDI_NEON_MIGRATION_URL"])
  await grant(name, "roles/secretmanager.secretAccessor", deployer);
await grant(
  "TROVIO_SIGNING_KEY",
  "roles/secretmanager.secretAccessor",
  runtime,
);
let changed = false;
for (const role of [
  "roles/firebasehosting.admin",
  "roles/cloudscheduler.admin",
]) {
  let b = policy.bindings.find((b) => b.role === role && !b.condition);
  if (!b) {
    b = { role, members: [] };
    policy.bindings.push(b);
  }
  if (!b.members.includes(deployer)) {
    b.members.push(deployer);
    changed = true;
  }
}
if (changed) {
  await cloudRequest(
    auth,
    `https://cloudresourcemanager.googleapis.com/v1/${project}:setIamPolicy`,
    "POST",
    { policy },
  );
  console.log(
    "Enabled Hosting and scheduled-job deployment for the existing CI service account.",
  );
}
console.log(
  "Deployment configuration ready. No credential values were printed or written to the repository.",
);
