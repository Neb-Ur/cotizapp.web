// Build only from tracked sources in a clean directory. Never load production .env files.
import { execFileSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { preserveServerConfig } from "../functions/scripts/lib/server-config.mjs";
import {
  cloudAuth,
  cloudRequest,
  secretValue,
} from "../functions/scripts/lib/sql-cloud.mjs";

const project = "trovio-qa-d71c8";
const origin = "https://" + project + ".web.app";
if (process.env.FIREBASE_PROJECT_ID !== project)
  throw Error("Specify FIREBASE_PROJECT_ID=trovio-qa-d71c8");
const cwd = mkdtempSync(join(tmpdir(), "trovio-qa-"));
const root = process.cwd();
const env = {
  ...process.env,
  GCLOUD_PROJECT: project,
  TROVIO_LOCAL_DEPLOY: "1",
  SQL_PROVIDER: "neon",
};
for (const k of Object.keys(env))
  if (
    /^(DATABASE_URL|TROVIO_MP_|TROVIO_RESEND_|FIREBASE_TOKEN|GOOGLE_APPLICATION_CREDENTIALS)/.test(
      k,
    )
  )
    delete env[k];
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
const read = (p) => readFileSync(join(cwd, p), "utf8");
const write = (p, s) => writeFileSync(join(cwd, p), s);
function patch(p, from, to) {
  const s = read(p),
    next = s.replace(from, to);
  if (s === next) throw Error("Unexpected source " + p);
  write(p, next);
}
try {
  const release = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  execFileSync("git", ["archive", "--output", join(cwd, "src.tar"), release]);
  run("tar", "-xf", "src.tar");
  for (const d of ["node_modules", "functions/node_modules"])
    symlinkSync(join(root, d), join(cwd, d), "dir");
  const sdk = JSON.parse(
    readFileSync(join(homedir(), ".config/trovio-qa/firebase.json")),
  );
  delete sdk.projectNumber;
  delete sdk.version;
  if (
    sdk.projectId !== project ||
    sdk.appId !== "1:434991386111:web:a03f5d42c1419c4ad96bca"
  )
    throw Error("QA SDK mismatch");
  process.env.TROVIO_LOCAL_DEPLOY = "1";
  const auth = await cloudAuth();
  const db = new URL(await secretValue(auth, "DATABASE_URL"));
  if (
    db.hostname !==
      "ep-empty-cake-b61uzmen-pooler.c-2.sa-east-1.aws.neon.tech" ||
    db.pathname !== "/trovio_qa" ||
    db.username !== "findi_runtime"
  )
    throw Error("QA database mismatch");
  const gate = JSON.parse(await secretValue(auth, "TROVIO_PILOT_GATE"));
  if (!gate.code || !gate.signingKey) throw Error("QA gate required");
  let existing = {};
  try {
    existing = (
      await cloudRequest(
        auth,
        "https://cloudfunctions.googleapis.com/v2/projects/" +
          project +
          "/locations/southamerica-west1/functions/api",
      )
    ).serviceConfig.environmentVariables;
  } catch (e) {
    if (e.code !== 404) throw e;
  }
  const config = preserveServerConfig(
    { SQL_PROVIDER: "neon", SQL_SCHEMA_VARIANT: "compact", ...existing },
    project,
    "true",
  );
  if (
    config.SQL_PROVIDER !== "neon" ||
    config.TROVIO_RESEND_ENABLED === "true" ||
    config.IMAGE_STORAGE_PROVIDER === "r2"
  )
    throw Error("Unexpected QA services");
  config.TROVIO_RELEASE = release;
  config.TROVIO_RESEND_ENABLED = "false";
  env.TROVIO_MP_WEBHOOK_ENABLED = config.TROVIO_MP_WEBHOOK_ENABLED || "false";
  write(
    "functions/.env",
    Object.entries(config)
      .map(([k, v]) => k + "=" + v)
      .join("\n") + "\n",
  );
  write(".firebaserc", JSON.stringify({ projects: { default: project } }));
  const firebase = JSON.parse(read("firebase.json"));
  patch(
    "functions/scripts/migrate-auto-catalog.mjs",
    'projectId !== "cotizapp-d71c8"',
    'projectId !== "trovio-qa-d71c8"',
  );
  delete firebase.hosting.predeploy;
  firebase.hosting.headers.push({
    source: "**",
    headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
  });
  write("firebase.json", JSON.stringify(firebase));
  patch(
    "src/app/core/config/firebase.config.ts",
    /const DEFAULT_FIREBASE_CONFIG: FirebaseOptions = \{[\s\S]*?\};/,
    "const DEFAULT_FIREBASE_CONFIG: FirebaseOptions = " +
      JSON.stringify(sdk) +
      ";",
  );
  patch(
    "src/app/app.component.ts",
    '<main id="main"',
    '<div style="background:#ffe785;color:#30280b;text-align:center;padding:8px">Trovio QA · Solo pruebas · Usa datos ficticios</div><main id="main"',
  );
  patch(
    "functions/src/index.ts",
    /  'FINDI_R2_ACCESS_KEY_ID',\s*'FINDI_R2_SECRET_ACCESS_KEY',/,
    "",
  );
  patch("functions/src/index.ts", "maxInstances: 10", "maxInstances: 2");
  patch(
    "functions/src/automotive/http.ts",
    /'https:\/\/trovio.cl',[\s\S]*?'https:\/\/cotizapp-d71c8.firebaseapp.com',/,
    JSON.stringify(origin) + ",",
  );
  for (const p of [
    "functions/src/automotive/domain.ts",
    "functions/src/automotive/billing.ts",
    "src/app/core/config/api.config.ts",
    "src/app/automotive/seo.ts",
  ])
    patch(p, /https:\/\/trovio\.cl/g, origin);
  patch(
    "functions/src/automotive/media.ts",
    "        uploaded = await uploadProductImage(",
    `        {
          const image=await prepareProductImage(body,contentType);
          const url='/api/auto/qa-photo/'+mediaId;
          await c.query('INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,content,url,thumbnail_url) VALUES($1,$2,$3,$4,$5,false,$6,$7,$7)',[mediaId,a.uid,storeId,type,target,image.main,url]);
          return {id:mediaId,url,thumbnail_url:url};
        }
        uploaded = await uploadProductImage(`,
  );
  patch(
    "functions/src/automotive/http.ts",
    "  router.use(limited('general', 1200));",
    `  router.use(limited('general', 1200));
 router.get('/qa-photo/:id',run(async(req,res)=>{
 const row=await service.one("SELECT content FROM findi.auto_media WHERE id=$1 AND NOT private AND target_type IN ('pieza','auto')",[req.params.id]);
 if(!row?.content)return res.sendStatus(404);
 res.type('image/webp').send(row.content);
 }));`,
  );
  patch(
    "functions/src/automotive/media.ts",
    "if (!m.private)",
    "if (!m.private && m.storage_path)",
  );
  patch(
    "src/app/automotive/client.ts",
    "  onAuthStateChanged,",
    "  sendEmailVerification, sendPasswordResetEmail, onAuthStateChanged,",
  );
  patch(
    "src/app/automotive/client.ts",
    /await this.request\('\/account\/verify-email'.*?;/,
    "await sendEmailVerification(this.user()!, {url:location.origin+safeNext(next)});",
  );
  patch(
    "src/app/automotive/client.ts",
    /await this.request\('\/account\/reset-password'.*?;/,
    "await sendPasswordResetEmail(await getFirebaseAuthInstance(),email.trim());",
  );
  patch("functions/src/index.ts", "export const catalogSync = catalogSchedule('cotizapp-d71c8');", "export const catalogSyncQA = catalogSchedule('trovio-qa-d71c8');");
  run("npm", "run", "build");
  run(
    "npm",
    "exec",
    "--yes",
    "--package=firebase-tools@15.32.1",
    "--",
    "firebase",
    "deploy",
    "--only",
    process.env.QA_API_ONLY === "1" ? "functions:api,hosting" : "functions,hosting",
    "--project",
    project,
    "--non-interactive",
  );
  const health = await (await fetch(origin + "/api/health")).json();
  if (health.data?.release !== release) throw Error("QA release mismatch");
  console.log("QA verified", origin, release);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
