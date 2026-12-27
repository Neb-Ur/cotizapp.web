const preservedKeys = new Set([
  "TROVIO_RELEASE",
  "TROVIO_RESEND_ENABLED",
  "TROVIO_REVIEW_EMAIL",
  "TROVIO_BRANCH_EDITS",
  "TROVIO_MP_COLLECTOR",
  "TROVIO_MP_APPLICATION",
  "TROVIO_MP_MODE",
  "TROVIO_MP_WEBHOOK_ENABLED",
  "TROVIO_MP_PUBLIC_KEY",
  "TROVIO_MP_GROWTH_PLAN",
  "TROVIO_MP_PRO_PLAN",

  "ALLOWED_ORIGINS",
  "REQUIRE_ADMIN_MFA",
  "IMAGE_STORAGE_PROVIDER",
  "R2_ACCOUNT_ID",
  "R2_BUCKET",
  "R2_PUBLIC_BASE_URL",
]);
const secretKey =
  /(?:PASSWORD|SECRET|TOKEN|PRIVATE_KEY|CREDENTIAL|DATABASE_URL|CONNECTION_STRING|DSN)/i;
export function preserveServerConfig(existing, project, requestedSql, requestedPrivateAccess) {
  const privateAccess = project === "trovio-qa-d71c8"
    ? "true"
    : requestedPrivateAccess ?? existing.TROVIO_PRIVATE_ACCESS ?? "true";
  if (!["true", "false"].includes(privateAccess))
    throw new Error("TROVIO_PRIVATE_ACCESS must be true or false");
  const selected = requestedSql || existing.USE_SQL_DATABASE || "false";
  if (!["true", "false"].includes(selected))
    throw new Error("USE_SQL_DATABASE must be true or false");
  const provider = existing.SQL_PROVIDER || "cloudsql";
  if (!["cloudsql", "neon"].includes(provider))
    throw new Error("SQL_PROVIDER must be cloudsql or neon");
  const variant = existing.SQL_SCHEMA_VARIANT;
  if (variant !== undefined && !["legacy", "compact"].includes(variant))
    throw new Error("SQL_SCHEMA_VARIANT must be legacy or compact");
  const preserved = Object.fromEntries(
    Object.entries(existing).filter(
      ([key]) =>
        !secretKey.test(key) &&
        (preservedKeys.has(key) || key.startsWith("COTIZAPP_")),
    ),
  );
  const config = {
    ...preserved,
    TROVIO_PRIVATE_ACCESS: privateAccess,
    USE_SQL_DATABASE: selected,
    SQL_PROVIDER: provider,
  };
  if (variant !== undefined) config.SQL_SCHEMA_VARIANT = variant;
  const defaults =
    provider === "cloudsql"
      ? {
          SQL_INSTANCE_CONNECTION_NAME: `${project}:us-east4:cotizapp-d71c8-instance`,
          SQL_DATABASE_NAME: "cotizapp-d71c8-database",
          SQL_DATABASE_USER: "findi_runtime",
        }
      : {};
  for (const key of [
    "SQL_INSTANCE_CONNECTION_NAME",
    "SQL_DATABASE_NAME",
    "SQL_DATABASE_USER",
  ])
    if (existing[key] || defaults[key])
      config[key] = existing[key] || defaults[key];
  return config;
}

// Bootstrap reconciliation for existing contracts without enabling checkout.
export function initializeMerchant(config, collector, application) {
  if (collector === undefined && application === undefined) return;
  for (const [key, value] of [
    ["TROVIO_MP_COLLECTOR", collector],
    ["TROVIO_MP_APPLICATION", application],
  ]) {
    if (!/^[1-9][0-9]{0,19}$/.test(value) || (config[key] && config[key] !== value))
      throw new Error("INVALID_OR_CONFLICTING_MERCHANT");
  }
  config.TROVIO_MP_COLLECTOR = collector;
  config.TROVIO_MP_APPLICATION = application;
}
