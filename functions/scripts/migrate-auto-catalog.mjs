import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  cloudAuth,
  cloudPool,
  database,
  instanceId,
  projectId,
  secretValue,
} from "./lib/sql-cloud.mjs";
import {
  HISTORICAL_MIGRATIONS,
  applySchemaMigrations,
} from "./lib/schema-migrations.mjs";
import { neonPoolOptions } from "../lib/database/neon-connection.js";

import {
  automotiveMigrationPlan,
  assertCleanupRelease,
  RETIRED_TABLES_MIGRATION,
} from "./lib/automotive-migrations.mjs";

async function main() {
  const envFile = fileURLToPath(new URL("../.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const env = process.env;
  if (env.USE_SQL_DATABASE !== "true")
    throw new Error("AUTO_CATALOG_REQUIRES_ACTIVE_SQL");
  if (
    projectId !== "cotizapp-d71c8" ||
    (env.GCLOUD_PROJECT && env.GCLOUD_PROJECT !== projectId)
  )
    throw new Error("AUTO_CATALOG_UNEXPECTED_PROJECT");
  const auth = await cloudAuth();
  let pool, close;
  if (env.SQL_PROVIDER === "neon") {
    const runtime = neonPoolOptions(await secretValue(auth, "DATABASE_URL"));
    const owner = neonPoolOptions(
      env.DATABASE_URL_UNPOOLED ||
        (await secretValue(auth, "FINDI_NEON_MIGRATION_URL")),
    );
    if (
      owner.host.includes("-pooler.") ||
      owner.host !== runtime.host.replace("-pooler.", ".") ||
      owner.database !== runtime.database ||
      owner.user === runtime.user
    ) {
      throw new Error("AUTO_CATALOG_NEON_MIGRATION_TARGET_MISMATCH");
    }
    pool = new pg.Pool({ ...owner, max: 1, connectionTimeoutMillis: 15_000 });
    close = () => pool.end();
  } else {
    if (env.SQL_PROVIDER && env.SQL_PROVIDER !== "cloudsql")
      throw new Error("AUTO_CATALOG_UNKNOWN_SQL_PROVIDER");
    if (
      (env.SQL_INSTANCE_CONNECTION_NAME &&
        env.SQL_INSTANCE_CONNECTION_NAME !==
          `${projectId}:us-east4:${instanceId}`) ||
      (env.SQL_DATABASE_NAME && env.SQL_DATABASE_NAME !== database)
    )
      throw new Error("AUTO_CATALOG_CLOUD_SQL_TARGET_MISMATCH");
    ({ pool, close } = await cloudPool(
      auth,
      "findi_migration",
      await secretValue(auth, "FINDI_SQL_MIGRATION_PASSWORD"),
      1,
    ));
  }
  try {
    const client = await pool.connect();
    try {
      const baseline = [...HISTORICAL_MIGRATIONS];
      if (env.SQL_SCHEMA_VARIANT === "compact")
        baseline.push("025-compact-schema.sql");
      const applied = await client.query(
        "SELECT version FROM public.findi_schema_migrations WHERE version=ANY($1::text[])",
        [baseline],
      );
      if (applied.rowCount !== baseline.length)
        throw new Error("AUTO_CATALOG_BASELINE_INCOMPLETE");
      const afterDeployment = process.argv.includes("--prune-legacy");
      const cleanupApplied = (
        await client.query(
          "SELECT version FROM public.findi_schema_migrations WHERE version=$1",
          [RETIRED_TABLES_MIGRATION],
        )
      ).rows.map((row) => row.version);
      if (afterDeployment && !cleanupApplied.length) {
        const response = await fetch("https://trovio.cl/api/health", {
          headers: { "Cache-Control": "no-cache" },
          signal: AbortSignal.timeout(30_000),
        });
        assertCleanupRelease(
          env.GITHUB_SHA || env.TROVIO_EXPECTED_RELEASE,
          response.ok ? await response.json() : null,
        );
      }
      const result = await applySchemaMigrations(client, {
        migrations: automotiveMigrationPlan(
          baseline,
          cleanupApplied,
          afterDeployment,
        ),
      });
      if (!afterDeployment && !cleanupApplied.length)
        console.log(
          "Retired-table cleanup deferred until the compatible backend is deployed.",
        );
      console.log(
        result.applied.length
          ? "Automotive MVP migrations applied."
          : "Automotive MVP migrations verified.",
      );
    } finally {
      client.release();
    }
  } finally {
    await close();
  }
}

main().catch((error) => {
  const message =
    error instanceof Error &&
    /^(?:AUTO_CATALOG_|NEON_DATABASE_|SQL_MIGRATION_)/.test(error.message)
      ? error.message
      : "DATABASE_MIGRATION_ACCESS_FAILED";
  console.error(
    "Auto catalog migration failed:",
    message,
    error?.response?.status || error?.code || "",
  );
  process.exitCode = 1;
});
