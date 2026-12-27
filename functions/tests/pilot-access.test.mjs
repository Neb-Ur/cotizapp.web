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

test("only false opens pages and catalog, leaving account authorization in place", async (t) => {
  const secret = JSON.stringify({
    enabled: false,
    code: "012345",
    signingKey: randomBytes(32).toString("hex"),
  });
  for (const mode of ["false", "true", "", "0", "FALSE"]) {
    const app = express();
    app.use(pilotAccess(secret, mode));
    app.get("/api/auto/admin", (_req, res) => res.sendStatus(401));
    app.get("*", (_req, res) => res.send("catalog"));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    const base = "http://127.0.0.1:" + server.address().port;
    for (const path of ["/", "/buscar", "/api/auto/catalog"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, mode === "false" ? 200 : 403);
      if (mode === "false") assert.equal(await response.text(), "catalog");
    }
    assert.equal(
      (await fetch(base + "/api/auto/admin")).status,
      mode === "false" ? 401 : 403,
    );
  }
});

test("public mode exposes the real catalog route but keeps admin and inventory protected", async (t) => {
  const { createAutoApp } = await import("../lib/automotive/http.js");
  const previous = process.env.TROVIO_PRIVATE_ACCESS;
  t.after(() => {
    if (previous === undefined) delete process.env.TROVIO_PRIVATE_ACCESS;
    else process.env.TROVIO_PRIVATE_ACCESS = previous;
  });
  const secret = JSON.stringify({
    code: "012345",
    signingKey: randomBytes(32).toString("hex"),
  });
  for (const mode of ["false", "true"]) {
    process.env.TROVIO_PRIVATE_ACCESS = mode;
    const app = createAutoApp(
      { catalog: async () => ({ items: [] }) },
      async () => assert.fail(),
      secret,
    );
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    const base = "http://127.0.0.1:" + server.address().port + "/api/auto/";
    const result = await fetch(base + "catalog");
    assert.equal(result.status, mode === "false" ? 200 : 403);
    if (mode === "false")
      assert.deepEqual((await result.json()).data.items, []);
    for (const route of ["admin", "inventory"])
      assert.equal(
        (await fetch(base + route)).status,
        mode === "false" ? 401 : 403,
      );
  }
});

test("public HTML never advertises an uncertain price or unavailable stock as a fixed offer", async (t) => {
  const { publicPages } = await import("../lib/automotive/pages.js");
  const app = express();
  const part = {
    id: "p", name: "Foco $& <delantero>", condition: "buen_estado",
    price: 32000, fromPrice: true, stock: 2, availability: "disponible",
    details: {}, store: { id: "s", name: "Tienda", demo: false },
  };
  app.use(publicPages({ part: async () => part }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/piezas/p/antiguo?ref=test";
  const html = await (await fetch(url)).text();
  assert.match(html, /Foco \$&amp; &lt;delantero&gt;/);
  assert.match(html, /rel="canonical" href="https:\/\/trovio.cl\/piezas\/p\/foco-delantero"/);
  assert.doesNotMatch(html, /"offers"|InStock/);
  part.fromPrice = false;
  part.availability = "vendida";
  part.stock = 0;
  const sold = await fetch(url);
  assert.match(sold.headers.get("x-robots-tag"), /noindex/);
  assert.doesNotMatch(await sold.text(), /application\/ld\+json/);
});
