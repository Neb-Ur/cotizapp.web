import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { pilotAccess } from "../lib/automotive/pilot-access.js";

test("pilot access protects pages and APIs and issues a signed expiring cookie", async (t) => {
  const app = express();
  app.use(
    pilotAccess(
      JSON.stringify({
        code: "012345",
        signingKey: randomBytes(32).toString("hex"),
      }),
    ),
  );
  app.post("/api/auto/support", (_req, res) => res.sendStatus(204));
  app.get("*", (_req, res) => res.send("private content"));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ["/privacidad", "/contacto", "/terminos-condiciones"]) {
    const publicPage = await fetch(base + path);
    assert.equal(publicPage.status, 200);
    assert.equal(publicPage.headers.get("set-cookie"), null);
    assert.match(publicPage.headers.get("x-robots-tag"), /noindex/);
  }
  assert.equal(
    (await fetch(base + "/api/auto/support", { method: "POST" })).status,
    204,
  );
  assert.equal(
    (await fetch(base + "/api/auto/admin/support", { method: "POST" })).status,
    403,
  );
  for (const path of [
    "/contacto/privado",
    "/api/auto/support",
    "/api/auto/admin/support",
    "/",
    "/mi-negocio",
    "/index.html",
    "/api/auto/catalog",
    "/sitemap.xml",
  ]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 403);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.ok(!(await r.text()).includes("private content"));
  }
  const enter = (code, next = "/mi-negocio") =>
    fetch(base + "/api/pilot-access", {
      method: "POST",
      redirect: "manual",
      body: new URLSearchParams({ code, next }),
    });
  assert.equal((await enter("12345")).status, 403);
  const accepted = await enter("012345", "//other.test");
  assert.equal(accepted.status, 303);
  assert.equal(accepted.headers.get("location"), "/");
  const cookieHeader = accepted.headers.get("set-cookie");
  assert.match(cookieHeader, /HttpOnly; Secure; SameSite=Lax/);
  const cookie = cookieHeader.split(";")[0];
  assert.equal(
    (await fetch(base + "/api/auto/catalog", { headers: { cookie } })).status,
    200,
  );
  assert.equal(
    (await fetch(base + "/", { headers: { cookie: cookie + "x" } })).status,
    403,
  );
  for (let i = 0; i < 5; i++) assert.equal((await enter("123456")).status, 403);
  assert.equal((await enter("012345")).status, 429);
});
