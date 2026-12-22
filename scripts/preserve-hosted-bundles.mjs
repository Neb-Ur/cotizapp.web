import { preserveHostedBundles } from "./hosted-bundles.mjs";

const base = process.env.PRODUCTION_URL || "https://cotizapp-d71c8.web.app";
async function pilotSession() {
  const probe = await fetch(base + "/", {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  if (probe.status !== 403) return;
  if (!["https://trovio.cl", "https://cotizapp-d71c8.web.app"].includes(base))
    throw Error("Unexpected hosting origin");
  const { cloudAuth, secretValue } =
    await import("../functions/scripts/lib/sql-cloud.mjs");
  const gate = JSON.parse(
    await secretValue(await cloudAuth(), "TROVIO_PILOT_GATE"),
  );
  const response = await fetch(base + "/api/pilot-access", {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
    body: new URLSearchParams({ code: gate.code, next: "/" }),
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (response.status !== 303 || !cookie?.startsWith("__session="))
    throw Error("Cannot access deployed bundle manifest");
  return cookie;
}

const { retained, total } = await preserveHostedBundles({
  base,
  cookie: await pilotSession(),
  output: process.env.HOSTED_BUNDLES_OUTPUT || "dist/cotizacion-web/browser",
  recovery:
    process.env.TROVIO_LOCAL_DEPLOY === "1"
      ? process.env.TROVIO_RECOVER_BUNDLES
      : undefined,
});
console.log(
  `Retained ${retained} bundles; ${total} versioned bundles available for open browser tabs.`,
);
