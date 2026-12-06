import pg from "pg";
import { existsSync } from "node:fs";
import { cloudAuth, secretValue, projectId } from "./lib/sql-cloud.mjs";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import { AutoService } from "../lib/automotive/service.js";
import {
  MOBILE_DEMO_ACCOUNTS,
  seedMobileDemoInventory,
} from "./lib/mobile-demo-inventory.mjs";

async function main() {
  if (
    !process.argv.includes("--apply") ||
    !process.argv.includes("--production-demo") ||
    process.env.CONFIRM_PROJECT_ID !== "cotizapp-d71c8" ||
    projectId !== "cotizapp-d71c8"
  )
    throw new Error("DEMO_EXPLICIT_PRODUCTION_AUTHORIZATION_REQUIRED");
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new Error("DEMO_REAL_AUTH_REQUIRED");
  if (!process.env.DEMO_PASSWORD) throw new Error("DEMO_PASSWORD_ENV_REQUIRED");
  const auth = await cloudAuth();
  const runtime = neonPoolOptions(await secretValue(auth, "DATABASE_URL"));
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const owner = neonPoolOptions(process.env.DATABASE_URL_UNPOOLED);
  if (
    owner.host !== runtime.host.replace("-pooler.", ".") ||
    owner.database !== runtime.database
  )
    throw new Error("DEMO_PRODUCTION_TARGET_MISMATCH");
  const pool = new pg.Pool({
    ...runtime,
    max: 1,
    connectionTimeoutMillis: 15000,
  });
  const identity = async (path, data) =>
    (
      await auth.request({
        url: `https://identitytoolkit.googleapis.com/v1/projects/${projectId}${path}`,
        method: "POST",
        data,
      })
    ).data;
  try {
    const service = new AutoService(pool),
      actors = {};
    const identities =
      (
        await identity("/accounts:lookup", {
          localId: Object.values(MOBILE_DEMO_ACCOUNTS).map((a) => a.uid),
        })
      ).users || [];
    // Validate all accounts and stores before changing any identity or inventory.
    for (const [key, expected] of Object.entries(MOBILE_DEMO_ACCOUNTS)) {
      const user = identities.find((u) => u.localId === expected.uid);
      const profile = await service.one(
        "SELECT * FROM findi.users WHERE id=$1",
        [expected.uid],
      );
      if (
        !user ||
        user.email !== expected.email ||
        !user.emailVerified ||
        user.disabled ||
        JSON.parse(user.customAttributes || "{}").demo !== true ||
        profile?.email !== expected.email ||
        profile.role !== "comprador" ||
        profile.api_extra?.demo !== true
      )
        throw new Error("DEMO_EXISTING_FLAGGED_IDENTITY_REQUIRED");
      actors[key] = {
        uid: expected.uid,
        email: expected.email,
        verified: true,
        admin: false,
        profile,
      };
      if (key !== "buyer") {
        const store = await service.owner(actors[key], undefined, true);
        if (
          store.auto_profile?.demo !== true ||
          store.auto_private?.demo !== true
        )
          throw new Error("DEMO_EXISTING_FLAGGED_STORE_REQUIRED");
      }
    }
    // Runtime cannot read the migration ledger; verify the new constraint via metadata instead.
    const constraint = await service.one(
      "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='findi.auto_parts'::regclass AND conname='auto_parts_condition_check'",
    );
    if (
      !constraint?.definition.includes("en_desarme") ||
      !constraint.definition.includes("nuevo")
    )
      throw new Error("DEMO_CURRENT_SCHEMA_REQUIRED");
    const inventory = await seedMobileDemoInventory(service, actors);
    for (const a of Object.values(MOBILE_DEMO_ACCOUNTS))
      await identity("/accounts:update", {
        localId: a.uid,
        password: process.env.DEMO_PASSWORD,
      });
    console.log(
      JSON.stringify({
        ...inventory,
        accounts: Object.values(MOBILE_DEMO_ACCOUNTS).map((a) => a.email),
        passwordsUpdated: true,
        passwordStorage:
          "Firebase Auth password hashes; no plaintext column in Neon",
      }),
    );
  } finally {
    await pool.end();
  }
}
main().catch((e) => {
  console.error(
    "Production demo seed failed:",
    /^DEMO_[A-Z_]+$/.test(e.message || "")
      ? e.message
      : e.code || e.response?.status || "DEMO_SETUP_FAILED",
  );
  process.exitCode = 1;
});
