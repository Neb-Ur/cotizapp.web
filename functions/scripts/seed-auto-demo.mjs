import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import pg from "pg";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import { AutoService } from "../lib/automotive/service.js";
import { assertDemoTarget, seedDemoInventory } from "./lib/demo-inventory.mjs";

async function main() {
  if (!process.env.AUTO_VALIDATION_ENV)
    throw new Error("DEMO_ENV_FILE_REQUIRED");
  const source = parseEnv(await readFile(".env.local", "utf8"));
  process.loadEnvFile(process.env.AUTO_VALIDATION_ENV);
  assertDemoTarget(process.env, source.DATABASE_URL_UNPOOLED);
  const pool = new pg.Pool({
    ...neonPoolOptions(process.env.DATABASE_URL),
    max: 1,
  });
  try {
    const service = new AutoService(pool);
    const actors = {};
    for (const [key, uid] of [
      ["vendor", "mvp-vendor"],
      ["other", "mvp-other"],
    ]) {
      const profile = await service.one(
        "SELECT * FROM findi.users WHERE id=$1",
        [uid],
      );
      if (!profile) throw new Error("DEMO_VALIDATION_ACCOUNTS_REQUIRED");
      actors[key] = {
        uid,
        email: profile.email,
        verified: true,
        admin: false,
        profile,
      };
    }
    console.log(JSON.stringify(await seedDemoInventory(service, actors)));
  } finally {
    await pool.end();
  }
}
main().catch((error) => {
  console.error(
    "Demo seed failed:",
    error.code ||
      (/^DEMO_/.test(error.message)
        ? error.message
        : "CHECK_VALIDATION_ENVIRONMENT"),
  );
  process.exitCode = 1;
});
