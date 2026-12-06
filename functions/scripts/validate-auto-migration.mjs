import { writeFile } from "node:fs/promises";
import pg from "pg";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import {
  HISTORICAL_MIGRATIONS,
  applySchemaMigrations,
} from "./lib/schema-migrations.mjs";
// Explicit disposable branch only. The production source endpoint is always rejected.
process.loadEnvFile(".env.local");
const connection = new URL(process.env.DATABASE_URL_UNPOOLED);
const targetName = process.argv[2],
  targetHost = process.argv[3];
if (
  !/^rfc-auto-validation-/.test(targetName || "") ||
  !/^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.neon\.tech$/.test(targetHost || "") ||
  targetHost.includes("-pooler.") ||
  connection.hostname.replace("-pooler.", ".") === targetHost
)
  throw new Error("EXPLICIT_DISPOSABLE_TARGET_REQUIRED");
connection.hostname = targetHost;
const pool = new pg.Pool({ ...neonPoolOptions(connection.toString()), max: 1 });
const client = await pool.connect();
try {
  const tables = [
    "users",
    "stores",
    "products",
    "store_products",
    "auto_donors",
    "auto_parts",
  ];
  const counts = async () => {
    const result = {};
    for (const table of tables) {
      const exists = (
        await client.query("SELECT to_regclass($1) AS name", ["findi." + table])
      ).rows[0].name;
      result[table] = exists
        ? Number(
            (await client.query(`SELECT count(*) AS n FROM findi.${table}`))
              .rows[0].n,
          )
        : 0;
    }
    return result;
  };
  const before = await counts();
  const result = await applySchemaMigrations(client, {
    migrations: [
      ...HISTORICAL_MIGRATIONS,
      "025-compact-schema.sql",
      "026-auto-parts-catalog.sql",
      "027-automotive-mvp.sql",
      "028-automotive-delivery-integrity.sql",
      "029-simple-piece-listings.sql",
      "030-self-service-stores.sql",
    ],
  });
  const after = await counts();
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error("MIGRATION_REMOVED_ROWS");
  const outputFile =
    process.env.AUTO_VALIDATION_ENV || "tmp/automotive/validation.env";
  await writeFile(
    outputFile,
    `DATABASE_URL=${JSON.stringify(connection.toString())}\nNEON_BRANCH=${targetName}\nAUTO_VALIDATION_HOST=${targetHost}\nFIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099\nTROVIO_SIGNING_KEY=local-validation-only\n`,
    { mode: 0o600 },
  );
  console.log(
    JSON.stringify({
      applied: result.applied,
      preservedRows: after,
      validationEnv: outputFile,
    }),
  );
} finally {
  client.release();
  await pool.end();
}
