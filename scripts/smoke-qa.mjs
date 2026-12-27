import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { legalVersion } from "../functions/lib/automotive/terms.js";
const read = (name) =>
  JSON.parse(readFileSync(homedir() + "/.config/trovio-qa/" + name + ".json"));
const sdk = read("firebase"),
  accounts = read("cuentas");
assert.equal(sdk.projectId, "trovio-qa-d71c8");
const base = "https://trovio-qa-d71c8.web.app";
const post = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const tokens = {};
for (const [role, { email, password, localId }] of Object.entries(accounts)) {
  const res = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" +
      sdk.apiKey,
    post({ email, password, returnSecureToken: true }),
  );
  assert.equal(res.status, 200, role);
  const data = await res.json();
  assert.equal(data.localId, localId);
  const payload = JSON.parse(
    Buffer.from(data.idToken.split(".")[1], "base64url"),
  );
  assert.equal(payload.aud, sdk.projectId);
  assert.equal(payload.email_verified, true);
  tokens[role] = data.idToken;
  console.log(role, "Firebase QA OK");
}
if (process.argv.includes("--auth-only")) process.exit(0);
assert.equal((await fetch(base + "/api/auto/catalog")).status, 403);
const gate = await fetch(base + "/api/pilot-access", {
  method: "POST",
  body: new URLSearchParams({ code: read("gate").code, next: "/" }),
  redirect: "manual",
});
assert.equal(gate.status, 303);
const Cookie = gate.headers.get("set-cookie").split(";")[0];
async function api(role, path, status = 200, opts = {}) {
  const res = await fetch(base + "/api/auto/" + path, {
    ...opts,
    headers: {
      ...opts.headers,
      Cookie,
      Authorization: "Bearer " + tokens[role],
    },
  });
  assert.equal(res.status, status, path + " " + res.status);
  return (await res.json()).data;
}
await api("buyer", "admin/support", 403);
await api("admin", "admin/ratings");
await api("seller", "inventory");
await api("buyer", "catalog");
await api(
  "seller",
  "inventory/billing/checkout",
  400,
  post({
    planId: "crecimiento",
    termsVersion: legalVersion,
    monthlyClp: 9990,
    recurringConsent: false,
  }),
);
const config = await api("seller", "config");
assert.deepEqual(
  config.sellerPlans.map((plan) => plan.id),
  ["gratis"],
);
assert.equal(config.businessMonthlyClp, undefined);
await api("buyer", "account/export");
for (const [planId, monthlyClp] of [
  ["crecimiento", 9990],
  ["profesional", 19990],
  ["basica", 1100],
]) {
  await api(
    "seller",
    "inventory/billing/checkout",
    403,
    post({
      planId,
      monthlyClp,
      termsVersion: legalVersion,
      recurringConsent: true,
      beforeVerification: true,
    }),
  );
}
const support = await fetch(
  base + "/api/auto/support",
  post({
    id: crypto.randomUUID(),
    name: "QA",
    email: accounts.buyer.email,
    consentVersion: legalVersion,
    message: "Prueba de soporte QA",
  }),
);
assert.equal(support.status, 200);
const { reference } = (await support.json()).data;
const ticket = (await api("admin", "admin/support?q=" + reference)).items[0];
assert.equal(ticket.data.email, accounts.buyer.email);
await api("admin", "admin/support/" + ticket.id, 200, {
  ...post({ state: "resuelto" }),
  method: "PATCH",
});
console.log(
  "QA gate, permissions, catalog, inventory, ratings, billing consent and support OK",
);
