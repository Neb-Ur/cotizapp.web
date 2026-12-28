import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { initializeMerchant, preserveServerConfig } from "../functions/scripts/lib/server-config.mjs";

const root = new URL("../", import.meta.url);
const readJson = (path) =>
  JSON.parse(readFileSync(new URL(path, root), "utf8"));

test("package scripts point to existing local Node entrypoints", () => {
  for (const path of ["package.json", "functions/package.json"]) {
    for (const [name, command] of Object.entries(readJson(path).scripts)) {
      let directory = new URL("./", new URL(path, root));
      for (const segment of command.split("&&").map((value) => value.trim())) {
        const changeDirectory = /^cd\s+(\S+)$/.exec(segment);
        if (changeDirectory)
          directory = new URL(`${changeDirectory[1]}/`, directory);
        for (const match of segment.matchAll(
          /\bnode\s+([^\s;&|]+\.(?:mjs|cjs|js))\b/g,
        )) {
          if (match[1].startsWith("dist/") || match[1].startsWith("lib/"))
            continue;
          assert.ok(
            existsSync(new URL(match[1], directory)),
            `${path} ${name}: ${match[1]}`,
          );
        }
      }
    }
  }
});

test("production preflight and CI require the compiled SSR smoke after building", () => {
  const scripts = readJson("package.json").scripts;
  assert.equal(scripts["test:ssr"], "node scripts/smoke-ssr.mjs");
  assert.match(
    scripts["preflight:production"],
    /npm run build && npm run test:ssr/,
  );
  const workflow = readFileSync(
    new URL(".github/workflows/firebase-mvp-ci.yml", root),
    "utf8",
  );
  assert.ok(
    workflow.indexOf("run: npm run test:ssr") >
      workflow.indexOf("run: npm run build"),
  );
  assert.ok(workflow.includes("run: npm run test:ssr"));
});

test("Firebase predeploy hooks retain bundle preservation and the Functions build", () => {
  for (const file of ["scripts/deploy-local.mjs", ".github/workflows/firebase-mvp-ci.yml"]) {
    assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /PRESERVE_HOSTED_BUNDLES.*false/);
  }
  const config = readJson("firebase.json");
  assert.ok(
    config.hosting.predeploy.includes(
      "node scripts/preserve-hosted-bundles.mjs",
    ),
  );
  assert.ok(
    config.functions.predeploy.includes("npm --prefix functions run build"),
  );
  assert.equal(
    config.functions.runtime,
    `nodejs${readJson("functions/package.json").engines.node}`,
  );
});

test("production deploys require main and cannot cancel an in-progress release", () => {
  const workflow = readFileSync(
    new URL(".github/workflows/firebase-mvp-ci.yml", root),
    "utf8",
  );
  assert.match(
    workflow,
    /group: cotizapp-\$\{\{ github\.ref \}\}\s+cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
  );
  const deploy = workflow.slice(workflow.indexOf("\n  deploy:"));
  const condition = deploy.slice(
    deploy.indexOf("if: >-"),
    deploy.indexOf("needs: ci"),
  );
  assert.match(condition, /github\.ref == 'refs\/heads\/main' &&/);
  assert.match(condition, /needs\.ci\.result == 'success' &&/);
  assert.match(condition, /inputs\.action == 'publish'/);
  assert.doesNotMatch(
    deploy.slice(0, deploy.indexOf("steps:")),
    /FIREBASE_SERVICE_ACCOUNT_JSON/,
  );
  assert.match(
    deploy,
    /name: Configure Firebase authentication\s+env:\s+FIREBASE_SERVICE_ACCOUNT_JSON:/,
  );
});

test("automotive deploy migration keeps its baseline and prunes only after publishing the compatible backend", async () => {
  const { automotiveMigrationPlan, RETIRED_TABLES_MIGRATION } =
    await import("../functions/scripts/lib/automotive-migrations.mjs");
  const historical = Object.keys(readJson("sql/findi/historical-sha256.json"));
  const before = automotiveMigrationPlan(historical, []);
  assert.ok(historical.every((version) => before.includes(version)));
  assert.ok(before.includes("027-automotive-mvp.sql"));
  assert.ok(!before.includes(RETIRED_TABLES_MIGRATION));
  assert.ok(
    automotiveMigrationPlan(historical, [], true).includes(
      RETIRED_TABLES_MIGRATION,
    ),
  );
  const workflow = readFileSync(
    new URL(".github/workflows/firebase-mvp-ci.yml", root),
    "utf8",
  );
  assert.ok(
    workflow.indexOf(
      "run: node functions/scripts/migrate-auto-catalog.mjs --prune-legacy",
    ) > workflow.indexOf("firebase deploy"),
  );
  for (const version of automotiveMigrationPlan(historical, [], true))
    assert.ok(existsSync(new URL("sql/findi/" + version, root)), version);
});

test("deploy preservation retains custom SQL connection settings", () => {
  const existing = {
    USE_SQL_DATABASE: "true",
    SQL_INSTANCE_CONNECTION_NAME: "test-project:test-region:custom-instance",
    SQL_DATABASE_NAME: "custom-database",
    SQL_DATABASE_USER: "custom-runtime",
  };
  const preserved = preserveServerConfig(existing, "test-project");
  for (const [key, value] of Object.entries(existing))
    assert.equal(preserved[key], value, key);
});

test("prerendered sitemap pages use URLs without trailing-slash redirects", () => {
  const config = readJson("firebase.json");
  assert.equal(config.hosting.trailingSlash, false);
  const routes = readFileSync(new URL("prerender-routes.txt", root), "utf8")
    .trim()
    .split(/\r?\n/);
  assert.ok(routes.every((path) => path === "/" || !path.endsWith("/")));
});

test("push to main publishes after successful CI, while manual validate and pull requests do not deploy", () => {
  const workflow = readFileSync(
    new URL(".github/workflows/firebase-mvp-ci.yml", root),
    "utf8",
  );
  const deploy = workflow.slice(workflow.indexOf("\n  deploy:"));
  const condition = deploy.slice(deploy.indexOf("if: >-"), deploy.indexOf("needs: ci"));
  assert.match(condition, /github\.event_name == 'push' \|\|\s+\(github\.event_name == 'workflow_dispatch' && inputs\.action == 'publish'\)/);
  assert.match(condition, /needs\.ci\.result == 'success'/);
  assert.match(condition, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(condition, /pull_request|'validate'/);
  assert.match(deploy, /environment:\s+name: production/);
  const local = readFileSync(new URL("scripts/deploy-local.mjs", root), "utf8");
  assert.ok(local.includes("firebase-tools@15.32.1"));
  assert.ok(workflow.includes("firebase-tools@15.32.1"));
  let last = -1;
  for (const stage of [
    "preserve-storage-config.mjs",
    "test:ssr",
    '"deploy"',
    "--prune-legacy",
    "smoke-production.mjs",
  ]) {
    const index = local.indexOf(stage);
    assert.ok(index > last, stage);
    last = index;
  }
});

test("local merchant initialization requires a complete matching pair and leaves checkout off", () => {
  const config = { TROVIO_MP_MODE: "off" };
  initializeMerchant(config);
  assert.throws(() => initializeMerchant(config, "123"));
  assert.throws(() => initializeMerchant(config, "123", "invalid"));
  assert.deepEqual(config, { TROVIO_MP_MODE: "off" });
  initializeMerchant(config, "123", "456");
  assert.throws(() => initializeMerchant(config, "789", "456"));
  assert.throws(() => initializeMerchant(config, "123", "789"));
  assert.deepEqual(config, {
    TROVIO_MP_MODE: "off",
    TROVIO_MP_COLLECTOR: "123",
    TROVIO_MP_APPLICATION: "456",
  });
});
