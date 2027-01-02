import net from "node:net";
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import http from "node:http";
assert.match(process.cwd(), /^\/private\/tmp\/trovio-e2e\.[A-Za-z0-9]{8}$/);
await assert.rejects(readFile("canary"), { code: "EPERM" });
for (const address of [
  { host: "127.0.0.1", port: 57830 },
  process.cwd() + "/forbidden.sock",
]) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", (e) =>
      ["EACCES", "EPERM"].includes(e.code) ? resolve() : reject(e),
    );
    probe.listen(address, () => {
      probe.close();
      reject(Error("sandbox missing"));
    });
  });
}
const dir = process.cwd() + "/dist/cotizacion-web/browser";
let found = false;
for (const file of await readdir(dir)) {
  if (!file.endsWith(".js")) continue;
  const js = await readFile(dir + "/" + file, "utf8");
  assert(!/AIza[\w-]{35}|cotizapp-d71c8\.firebaseapp\.com/.test(js));
  if (js.includes("demo-e2e-isolated")) found = true;
}
assert(found);
console.log("PASS file, TCP and Unix bind controls; sanitized Firebase bundle");
const port = 57829;
let active;
const listener = http.createServer((req, res) =>
  active ? active(req, res) : res.writeHead(503).end(),
);
await new Promise((resolve, reject) =>
  listener.once("error", reject).listen(port, "127.0.0.1", resolve),
);

const blocked = [];
const deny = () => {
  blocked.push("node");
  throw Error("offline");
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (!port || opts?.host !== "127.0.0.1" || Number(opts.port) !== port)
    return deny();
  return connect.apply(this, args);
};
const lookup = dns.lookup;
for (const api of [
  dns,
  dns.promises,
  dns.Resolver.prototype,
  dns.promises.Resolver.prototype,
]) {
  for (const name of Object.getOwnPropertyNames(api))
    if (/^(lookup|resolve|reverse)/.test(name)) api[name] = deny;
}
dns.lookup = (host, ...args) =>
  host === "127.0.0.1" ? lookup(host, ...args) : deny();
syncBuiltinESMExports();
// Import application and browser code only after installing the socket and DNS guards.
listener.unref();
const { chromium } = await import("playwright");
const browser = await chromium.launch({
  args: [
    "--disable-background-networking",
    "--disable-quic",
    "--disable-features=AsyncDns,DnsOverHttps",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--proxy-server=http://127.0.0.1:0",
    "--proxy-bypass-list=127.0.0.1",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  ],
});
console.log("browser ready");
const { expect } = await import("@playwright/test");

const express = (await import("../functions/node_modules/express/index.js"))
  .default;
const {pg_trgm}=await import("../functions/node_modules/@electric-sql/pglite/dist/contrib/pg_trgm.js");
const { PGlite } =
  await import("../functions/node_modules/@electric-sql/pglite/dist/index.js");
const { AutoService } = await import("../functions/lib/automotive/service.js");
const { MercadoPagoBilling } =
  await import("../functions/lib/automotive/billing.js");
const { createAutoApp } = await import("../functions/lib/automotive/http.js");
const { dispatchOutbox } =
  await import("../functions/lib/automotive/outbox.js");
const { TERMS_VERSION } = await import("../functions/lib/automotive/domain.js");
const { applySchemaMigrations, HISTORICAL_MIGRATIONS } =
  await import("../functions/scripts/lib/schema-migrations.mjs");
async function fixture() {
  const db = new PGlite({extensions:{pg_trgm}});
  const query = async (sql, args) => {
    const result = await db.query(sql, args);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  const migrationClient = {
    query: async (sql, args) =>
      args ? query(sql, args) : (await db.exec(sql)).at(-1),
  };
  await applySchemaMigrations(migrationClient, {
    migrations: [
      ...HISTORICAL_MIGRATIONS,
      "025-compact-schema.sql",
      "026-auto-parts-catalog.sql",
      "027-automotive-mvp.sql",
      "028-automotive-delivery-integrity.sql",

      "029-simple-piece-listings.sql",
      "030-self-service-stores.sql",
      "031-remove-retired-tables.sql",
      "032-piece-conditions.sql",
      "033-vehicle-model-reference.sql",
      "034-chile-vehicle-reference.sql",
      "035-curated-chile-models.sql",
      "036-piece-quantities.sql",
      "037-business-profile.sql",
      "038-seller-benefits.sql", "039-business.sql", "040-chilean-territories.sql", "041-admin-traffic.sql", "042-business-verification.sql", "043-search-exposure.sql", "044-customer-reviews.sql", "045-independent-donor-quota.sql", "046-review-author.sql", "047-pending-privacy.sql", "048-external-catalog.sql", "049-external-photos.sql", "050-catalog-sync.sql", "051-external-search.sql", "052-catalog-filters.sql", "053-store-rights.sql", "054-indexed-stores.sql", "055-index-review.sql", "056-current-price.sql", "057-advertising.sql", "058-advertising-access.sql", "059-seller-ads.sql",
    ],
  });
  let next = Promise.resolve();
  const pool = {
    query,
    connect: async () => {
      const previous = next;
      let unlock;
      next = new Promise((r) => (unlock = r));
      await previous;
      return { query, release: unlock };
    },
  };
  const service = new AutoService(pool);
  await query(
    "INSERT INTO findi.users(id,role,name,email,auto_terms_version,auto_terms_at) VALUES('vendor','comprador','vendor','vendor@example.test',$1,now())",
    [TERMS_VERSION],
  );
  await query(
    "INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version,auto_profile) VALUES($1,$2,$1,'desarmaduria','Santiago','56912345678','activo',now(),$3,$4)",
    [
      "store",
      "vendor",
      TERMS_VERSION,
      { pickup: "Retiro coordinado", whatsapp: true },
    ],
  );
  return { db, query, service };
}
const prices = { crecimiento: 9990, profesional: 19990 };
const names = {
  crecimiento: "Crecimiento",
  profesional: "Profesional",
  gratis: "Gratis",
};
function provider(service) {
  const state = {
    posts: 0,
    issued: new Set(),
    contracts: new Map(),
    charges: new Map(),
    visible: true,
    searches: 0,
    payments: {},
    mode: "hosted",
    reject: false,
  };
  const merchant = { collector_id: 123, application_id: 456 };
  const cycle = (id) => ({
    transaction_amount: prices[id],
    currency_id: "CLP",
    frequency: 1,
    frequency_type: "months",
  });
  const config = { mode: "hosted", collector: "123", application: "456" };
  state.card = () => {
    state.mode = "card";
    Object.assign(config, {
      mode: "card",
      publicKey: "fixture-public",
      templates: { crecimiento: "crecimiento", profesional: "profesional" },
    });
  };
  service.billing = new MercadoPagoBilling(
    "fixture",
    async (url, options) => {
      const u = new URL(url),
        p = u.pathname;
      const json = Response.json.bind(Response);
      if (p.startsWith("/preapproval_plan/")) {
        const id = p.split("/").pop();
        return json({
          ...merchant,
          id,
          status: "active",
          auto_recurring: cycle(id),
          back_url: "https://trovio.cl/mi-negocio?billing=return",
        });
      }
      if (p === "/preapproval" && options.method === "POST") {
        const b = JSON.parse(options.body);
        state.posts++;
        const id = "sub" + state.posts;
        if (config.mode === "card") {
          assert(state.issued.delete(b.card_token_id));
          assert.equal(b.status, "authorized");
          assert(!b.auto_recurring);
          if (state.reject)
            return json({ code: "invalid_card_token" }, { status: 400 });
        }
        state.charges.set(id, []);
        state.remote = {
          ...merchant,
          id,
          external_reference: b.external_reference,
          preapproval_plan_id: b.preapproval_plan_id,
          auto_recurring: b.auto_recurring ?? cycle(b.preapproval_plan_id),
          status: b.status,
          ...(state.omit
            ? {}
            : {
                card_id: b.card_token_id ? "fixture-card" : null,
                summarized: { charged_quantity: 0, pending_charge_quantity: 0 },
              }),
          init_point:
            "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=" +
            id,
        };
        state.contracts.set(id, state.remote);
        if (
          [...state.contracts.values()].filter((r) => r.status !== "cancelled")
            .length > 1
        )
          blocked.push("overlapping contracts");
        if (state.timeout) {
          state.timeout = false;
          throw Error("accepted but reply lost");
        }
        return json(state.remote);
      }
      if (p === "/preapproval/search") {
        state.searches++;
        const results = state.visible ? [...state.contracts.values()] : [];
        return json({ results, paging: { total: results.length } });
      }
      if (p.startsWith("/preapproval/")) {
        const r = state.contracts.get(p.split("/").pop());
        if (options.method === "PUT") {
          assert.equal(JSON.parse(options.body).status, "cancelled");
          if (state.accountRace) {
            assert.equal(r.status, "pending");
            r.status = "authorized";
            r.payment_method_id = "account_money";
            r.card_id = "";
            state.raced = true;
            state.charge(71, 0);
            state.hidden = state.charges.get(r.id).splice(0);
            r.summarized.charged_quantity = 0;
          }
          r.status = "cancelled";
        }
        return json(r);
      }
      const all = [...state.charges.values()].flat();
      if (p === "/authorized_payments/search") {
        const results = u.searchParams.has("payment_id")
          ? all.filter(
              (c) => String(c.payment.id) === u.searchParams.get("payment_id"),
            )
          : state.charges.get(u.searchParams.get("preapproval_id"));
        return json({ results, paging: { total: results.length } });
      }
      if (p.startsWith("/authorized_payments/"))
        return json(all.find((c) => String(c.id) === p.split("/").pop()));
      if (p.startsWith("/v1/payments/"))
        return json(state.payments[p.split("/").pop()]);
      blocked.push("provider");
      throw Error("unexpected mock operation");
    },
    config,
  );
  state.charge = (id, days, status = "approved") => {
    const r = state.remote,
      date = new Date(Date.now() - days * 86400000).toISOString();
    const shared = {
      currency_id: "CLP",
      transaction_amount: r.auto_recurring.transaction_amount,
    };
    if (r.summarized && status === "approved") r.summarized.charged_quantity++;
    state.charges.get(r.id).push({
      ...shared,
      id: id + 90,
      status: "processed",
      preapproval_id: r.id,
      debit_date: date,
      payment: { id, status },
    });
    state.payments[id] = {
      ...shared,
      id,
      status,
      collector_id: 123,
      live_mode: true,
      external_reference: r.external_reference,
      date_approved: date,
      transaction_amount_refunded: 0,
    };
  };
  return state;
}
async function run(mobile, scenario) {
  const { db, query, service } = await fixture();
  const mp = provider(service);
  const secret = randomUUID(),
    email = "vendor@example.test",
    id = "vendor";
  const user = {
    localId: id,
    email,
    emailVerified: true,
    providerUserInfo: [{ providerId: "password", email }],
  };
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const jwt =
    encode({ alg: "none" }) +
    "." +
    encode({
      user_id: id,
      sub: id,
      iat: now,
      exp: now + 3600,
      auth_time: now,
      email,
      email_verified: true,
      firebase: { sign_in_provider: "password" },
    }) +
    ".";
  const app = createAutoApp(
    service,
    async (token) => {
      if (token !== jwt) throw Error("invalid fixture");
      return { uid: id, email, email_verified: true };
    },
    undefined,
    secret,
  );
  app.use(express.static(dir, { index: false, redirect: false }));
  app.get(["/","/buscar","/negocios/:id/:slug","/login", "/mi-negocio","/publicar-mi-negocio","/sucursales","/piezas/:id/:slug"], (_, res) =>
    res.sendFile(dir + "/index.html"),
  );
  active = app;
  const origin = "http://127.0.0.1:" + port;
  const ctx = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6500);
  const issues = [],
    requests = [],
    consoleCodes = [];
  const RealDate = Date;
  const realNow = RealDate.now;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(Date.now());
    }
  };
  try {
    await ctx.routeWebSocket("**/*", (ws) => {
      issues.push("ws");
      ws.close();
    });
    await ctx.addInitScript(() => {
      localStorage.setItem("trovio.analytics", "no");
      Object.assign(window, {
        __FIREBASE_CONFIG__: {
          apiKey: "local-only",
          projectId: "demo-e2e-isolated",
          authDomain: "localhost",
        },
        __FIREBASE_AUTH_EMULATOR_URL__: location.origin,
      });
    });
    await ctx.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.href === "https://sdk.mercadopago.com/js/v2")
        return route.fulfill({
          contentType: "text/javascript",
          body: `
 window.MercadoPago=class {bricks(){return {create:async(type,id,{callbacks,initialization})=>{
 const button=document.createElement('button');button.textContent='Token '+initialization.amount;
 let pending;button.onclick=async()=>{const token=await (pending??=window.issueToken());callbacks.onSubmit({token});callbacks.onSubmit({token})};
 document.getElementById(id).append(button);callbacks.onReady();return {unmount:()=>button.remove()}
 }}}}`,
        });
      if (url.href === mp.remote?.init_point)
        return route.fulfill({
          contentType: "text/html",
          body: "<h1>Proveedor simulado</h1>",
        });
      if (url.origin !== origin) {
        issues.push("external " + url.hostname);
        return route.abort();
      }
      if (url.pathname.endsWith("accounts:signInWithPassword"))
        return route.fulfill({
          json: {
            ...user,
            idToken: jwt,
            refreshToken: "local-only",
            expiresIn: "3600",
          },
        });
      if (url.pathname.endsWith("accounts:lookup"))
        return route.fulfill({ json: { users: [user] } });
      return route.continue();
    });
    await page.exposeFunction("issueToken", () => {
      const t = randomUUID();
      mp.last = t;
      mp.issued.add(t);
      return t;
    });
    page.on("pageerror", (e) => issues.push(e.name));
    page.on("console", (m) => {
      if (["warning", "error"].includes(m.type())) {
        const code = m
          .text()
          .match(
            /^Failed to load resource: the server responded with a status of (\d+)/,
          )?.[1];
        if (code) consoleCodes.push(Number(code));
        if (!["400", "409", "422", "503"].includes(code))
          issues.push(m.type() + " " + (code || "other"));
      }
    });
    page.on("requestfailed", (r) =>
      issues.push(new URL(r.url()).pathname + " " + r.failure()?.errorText),
    );
    page.on("response", (r) => {
      const path = new URL(r.url()).pathname;
      if (path === checkout) requests.push(r.status());
      if (r.status() >= 400 && path !== checkout)
        issues.push(path + " " + r.status());
    });
    const data = async () =>
      (await query("SELECT auto_private FROM findi.stores WHERE id='store'"))
        .rows[0].auto_private;
    const sub = async () => (await data()).subscription;
    const usage = page.locator(".seller-plan-usage");
    const btn = (name) => page.getByRole("button", { name, exact: true });
    const plan = async (key) => {
      await expect(usage.locator("h2")).toHaveText("Plan " + names[key]);
      await expect(usage).toContainText(
        "0 de " +
          { gratis: 100, crecimiento: 250, profesional: 1000 }[key] +
          " piezas",
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    };
    const choose = (key) =>
      page
        .locator(".seller-plan-card")
        .filter({ hasText: names[key] })
        .locator("button");
    const checkout = "/api/auto/inventory/billing/checkout";
    async function post(body, status) {
      const result = await page.evaluate(
        async ({ checkout, jwt, body }) => {
          const r = await fetch(checkout, {
            method: "POST",
            headers: {
              Authorization: "Bearer " + jwt,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          });
          return [r.status, (await r.json()).error?.code];
        },
        { checkout, jwt, body },
      );
      assert.equal(result[0], status);
      return result[1];
    }
    async function action(name, path, status = 200) {
      const inventory =
        path === "checkout" && mp.mode === "hosted"
          ? null
          : page.waitForResponse(
              (r) => r.url() === origin + "/api/auto/inventory",
            );
      const response = page.waitForResponse((r) =>
        r.url().endsWith("/billing/" + path),
      );
      if (name.startsWith("Token ")) await btn(name).dblclick();
      else await btn(name).click();
      const r = await response;
      if (inventory) inventory.catch(() => {});
      assert.equal(r.status(), status);
      if (inventory) {
        const inv = await inventory;
        assert.equal(inv.status(), 200);
        assert.equal(
          (await inv.json()).data.subscription.status,
          (await sub()).status,
        );
      }
      // Hosted navigation discards the response body. The simulated landing page and SQL verify the redirect.
      if (!inventory) return;
      const json = await r.json();
      if (status === 200)
        assert.equal(json.data.subscription.status, (await sub()).status);
      return json;
    }
    async function buy(key, hosted = false, reject = false) {
      const details = choose(key).locator("..");
      if (!(await choose(key).isVisible())) await details.locator("summary").click();
      await choose(key).click();
      const consent = page.getByRole("checkbox", { name: /Acepto el cobro/ });
      await expect(consent).not.toBeChecked();
      await expect(consent).toBeEnabled();
      await expect(page.getByLabel("Correo del pagador")).toHaveCount(0);
      const name = hosted
        ? "Continuar al pago"
        : "Token " + prices[key];
      if (!hosted) await expect(btn(name)).toHaveCount(0);
      await consent.check();
      const early = page.getByRole("checkbox",{name:/Elijo contratar antes/});
      await expect(early).not.toBeChecked();
      if(hosted) await expect(btn(name)).toBeDisabled();
      else await expect(btn(name)).toHaveCount(0);
      await early.check();
      const before = mp.posts,
        n = requests.length;
      mp.reject = reject;
      const json = await action(name, "checkout", reject ? 422 : 200);
      const s = await sub();
      assert.equal(s.planId, key);
      assert.equal(s.amount, prices[key]);
      assert(Date.parse(s.consentAt));
      assert.equal(mp.posts, before + 1);
      assert.equal(requests.length, n + 1);
      if (!hosted) assert.equal(mp.issued.size, 0);
      if (reject) {
        assert.equal(json.error.code, "BILLING_CARD_REJECTED");
        assert.equal(s.status, "cancelled");
        return;
      }
      assert.equal(s.status, hosted ? "pending" : "authorized");
      if (hosted) {
        await page.getByText("Proveedor simulado").waitFor();
        await page.goto(origin + "/mi-negocio?billing=return");
        await page
          .getByText("Estado de suscripción actualizado.")
          .first()
          .waitFor();
        await expect(usage).toContainText("pendiente de pago");
      } else await expect(usage).toContainText("autorizada por Mercado Pago");
      await plan("gratis");
    }
    const first = mobile ? "profesional" : "crecimiento",
      second = mobile ? "crecimiento" : "profesional";
    const body = {
      planId: first,
      monthlyClp: prices[first],
      recurringConsent: true, termsVersion:"2027-01-01.1",beforeVerification:true,
    };
    if (scenario === "territories") {
      await page.goto(origin+"/buscar?q=farozzz");
      await expect(page.getByRole("link",{name:"Consultar a Trovio por WhatsApp"})).toHaveAttribute("href",/wa.me.*farozzz/);
      await page.locator('input[name="q"]').fill("Mot");
      await page.getByRole("option",{name:"Motor",exact:true}).click();
      await expect(page.locator('input[name="q"]')).toHaveValue("Motor");
      await page.goto(origin + "/publicar-mi-negocio");
      await expect(page.locator("seller-plans")).toHaveCount(0);
      await query("UPDATE findi.stores SET auto_private=jsonb_build_object('planWelcomePending',true) WHERE id='store'");
      const region = page.getByRole("combobox",{name:"Región",exact:true});
      const commune = page.getByRole("combobox",{name:"Comuna",exact:true});
      const city = page.getByLabel("Ciudad", {exact:true});
      await expect(region.locator("option")).toHaveCount(17);
      await region.selectOption("La Araucanía");
      await commune.selectOption("Temuco");
      await expect(page.locator('datalist option[value="Labranza"]')).toHaveCount(1);
      await city.fill("Labranza");
      await region.selectOption("Los Lagos");
      await expect(city).toHaveValue("");
      await expect(commune).toHaveValue("");
      await expect(commune.locator('option[value="Temuco"]')).toHaveCount(0);
      await commune.selectOption("Puerto Montt");
      await city.fill("Alerce");
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    await page.goto(origin + "/login?next=%2Fmi-negocio");
    await page.getByLabel("Correo electrónico", { exact: true }).fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill("fixture-only");
    await btn("Mostrar contraseña").click();
    await expect(page.locator('input[name="password"]')).toHaveAttribute("type","text");
    await btn("Ocultar contraseña").click();
    await expect(page.locator('input[name="password"]')).toHaveAttribute("type","password");
    await btn("Ingresar").click();
    if (scenario === "territories") {
      await expect(page).toHaveURL(/tab=subscription/);
      await plan("gratis");
      await expect(usage.locator('[aria-current="true"]')).toContainText("Gratis");
      if(!mobile){
        await btn("Plan siguiente").click();
        await expect.poll(()=>page.locator(".plan-options").evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
        await btn("Plan anterior").click();
      }
      await expect(usage.locator(".business-access summary")).toContainText("79.990");
      await expect.poll(async () => (await data()).planWelcomePending).toBeUndefined();
      await page.getByRole("link",{name:"Continuar con Gratis"}).click();
      await expect(page.locator(".inventory-search")).toBeVisible();
      await page.goto(origin+"/mi-negocio");
      console.log("PASS first verified visit shows Business and preselects Gratis only once");
    }
    await expect(page.locator(".inventory-search")).toBeVisible();
    if (scenario === "territories") {
      await page.goto(origin+"/mi-negocio?tab=profile");
      await btn("Editar perfil").click();
      await page.getByRole("combobox",{name:"Región",exact:true}).selectOption("La Araucanía");
      await page.getByRole("combobox",{name:"Comuna",exact:true}).selectOption("Temuco");
      await page.getByLabel("Ciudad",{exact:true}).fill("Labranza");
      await page.evaluate(()=>Object.defineProperty(navigator, "geolocation", {
        value: {getCurrentPosition: ok=>ok({coords:{latitude:-38.74,longitude:-72.73}})}
      }));
      await btn("Usar mi ubicación GPS").click();
      await expect(page.getByText("Punto GPS seleccionado para el negocio.")).toBeVisible();
      await page.locator('input[name="profileAddress"]').fill("Calle de prueba 123");
      await page.locator('input[name="responsibleName"]').fill("Nombre Ejemplo");
      await page.locator('input[name="responsibleRut"]').fill("12.345.678-5");
      await btn("Guardar cambios").click();
      await expect(page.getByText("Perfil del negocio actualizado.")).toBeVisible();
      await page.reload();
      await btn("Editar perfil").click();
      await expect(page.getByRole("combobox",{name:"Región",exact:true})).toHaveValue("La Araucanía");
      await expect(page.getByRole("combobox",{name:"Comuna",exact:true})).toHaveValue("Temuco");
      await expect(page.getByLabel("Ciudad",{exact:true})).toHaveValue("Labranza");
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await query("UPDATE findi.stores SET auto_email_verified_at=now() WHERE id='store'");
      await page.reload();
      await expect(page.locator("store-verification input[type=file]")).toHaveCount(0);
      await btn("Generar código de verificación").click();
      const code=await page.locator(".trust-code b").innerText();
      assert.match(code,/^TRV-\d{6}$/);
      const href = await page.getByRole("link",{name:"Enviar fotos por WhatsApp"}).getAttribute("href");
      const message = new URL(href).searchParams.get("text");
      assert(message.includes(code));
      assert(message.includes("Nombre Ejemplo, responsable de "));
      await btn("Ya envié las fotos y el video").click();
      await expect(page.getByText("Pendiente de revisión",{exact:true})).toBeVisible();
      await assert.rejects(service.store("store"));
      const {decide}=await import("../functions/lib/automotive/verification.js");
      const admin={uid:"admin",verified:true,admin:true};
      const review=(await query("SELECT id FROM findi.store_reviews WHERE store_id='store'")).rows[0];
      await decide(service,admin,{...review,code,receivedAt:new Date().toISOString(),senderChecked:true,action:'revision'});
      await decide(service,admin,{...review,action:'verificado',checks:Array(7).fill(true)});
      await btn("Actualizar estado").click();
      await expect(page.getByText(/Tu negocio ha sido verificado/)).toBeVisible();
      await page.goto(origin+"/negocios/store/store");
      await expect(page.locator("summary.verified-seal")).toBeVisible();
      await expect(page.locator(".trust-gallery img")).toHaveCount(0);
      assert.deepEqual(issues,[]);
      assert.deepEqual(blocked,[]);
      console.log("PASS search, onboarding and WhatsApp verification");
      return;
    }
    if (scenario === "business") {
      await query("UPDATE findi.stores SET auto_profile=auto_profile || jsonb_build_object('verificationMethod','video') WHERE id='store'");
      await query(`INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status,reviewed_at,reviewed_by,used_at)
        SELECT gen_random_uuid(),id,'video',id,now(),'verificado',auto_verified_at,'admin',auto_verified_at
        FROM findi.stores WHERE id='store'`);
      await query(
        "UPDATE findi.stores SET commune='Maipú',city='Santiago',auto_private=$1 WHERE id='store'",
        [{ subscription: { planId: "business", paidUntil: "2099-01-01" } }],
      );
      const { branches } = await import("../functions/lib/automotive/branches.js");
      const actor = { uid: id, verified: true, email };
      const partId = randomUUID();
      await service.saveParts(actor, [
        {
          id: partId,
          revision: 0,
          name: "Alternador",
          system: "Iluminación",
          stock: 2,
          price: 60000,
          condition: "buen_estado",
          state: "publicado",
          availability: "disponible",
          confirmAvailability: true,
          vehicle: { make: "Toyota", model: "Yaris", year: 2014 },
        },
      ]);
      const offers = [];
      for (const name of ["Quilicura", "Rancagua"]) {
        const b = await branches(service, actor, "create", {
          storeId: "store",
          name,
          commune: name,
          city: name,
          phone: "56911112222",
          whatsapp: "56933334444",
          whatsapp_enabled: true,
        });
        offers.push({
          branchId: b.id,
          revision: 0,
          stock: offers.length ? 0 : 1,
          priceMode: "fixed",
          priceOverrideClp: 55000,
          state: "publicado",
        });
      }
      await branches(service, actor, "offers", {
        partId,
        storeId: "store",
        revision: 1,
        offers,
      });
      const url = origin + "/piezas/" + partId + "/alternador";
      await page.goto(url);
      await expect(page.locator(".detail-price")).toContainText(/Desde.*55.000/);
      await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
      await page.getByRole("radio", { name: /Quilicura/ }).check();
      await expect(page.locator('a[href^="tel:"]').first()).toHaveAttribute(
        "href",
        "tel:+56911112222",
      );
      await expect(
        page.locator('.store-contact-card button.store-whatsapp'),
      ).toBeVisible();
      await page.evaluate(() => { window.open = url => {window.qaUrl = url; return null;} });
      await page.locator('.store-contact-card button.store-whatsapp').click();
      await page.getByRole('button',{name:'Acepto e ir a WhatsApp'}).click();
      assert.match(await page.evaluate(() => window.qaUrl), /56933334444.*Quilicura/);
      await page.goto(origin + "/sucursales");
      const open = async () => {
        const summary = page.locator("summary").filter({ hasText: "Alternador" });
        await summary.click();
      };
      await open();
      await page.getByLabel("Precio general en CLP").fill("65000");
      page.on("dialog", (d) => d.accept());
      const changed = page.waitForResponse(
        (r) => r.url().endsWith("/offers") && r.request().method() === "PATCH",
      );
      await btn("Guardar cambios").click();
      assert.equal((await changed).status(), 200);
      await expect(page.getByLabel("Precio general en CLP")).toBeEnabled();
      assert.equal(
        (await service.part(partId)).offers.find((o) => o.commune === "Maipú")
          .price,
        65000,
      );
      await page
        .locator(".offer")
        .filter({ hasText: "Quilicura" })
        .getByRole("button", { name: "Vender una unidad" })
        .click();
      await expect(
        page.locator("summary").filter({ hasText: "Alternador" }),
      ).toContainText("2 unidades");
      await page.goto(url);
      await expect(page.locator(".detail-price")).toContainText(/65.000/);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.deepEqual(issues, []);
      assert.deepEqual(blocked, []);
      console.log("PASS Business");
      return;
    }
    await expect(usage).toHaveCount(0);
    await page.getByRole("link", {name: "Suscripción", exact:true}).click();
    await expect(page.locator(".inventory-search")).toHaveCount(0);
    await expect(page.locator(".inventory-add")).toHaveCount(0);
    await plan("gratis");
    await post({ ...body, monthlyClp: 1 }, 400);
    await post({ ...body, recurringConsent: false }, 400);
    await post({ ...body, beforeVerification: false }, 409);
    assert(!(await sub()));
    assert.equal(mp.posts, 0);
    console.log("PASS consent and price 400");
    page.on("dialog", (d) => d.accept());
    const refresh = () => action("Actualizar estado del pago", "refresh");
    if (scenario !== "main") {
      mp.omit = scenario === "absent";
      mp.accountRace = scenario === "account_money";
      if (scenario === "absent") {
        mp.timeout = true;
        mp.visible = false;
        assert.equal(await post(body, 503), "BILLING_UNAVAILABLE");
        await page.goto(origin + "/mi-negocio?tab=subscription");
        await plan("gratis");
        await refresh();
        assert.equal((await sub()).status, "creating");
        assert.equal(await post(body, 409), "BILLING_PENDING");
        mp.visible = true;
        await refresh();
        assert.equal((await sub()).status, "pending");
        assert.equal(mp.searches, 2);
        assert.equal(mp.posts, 1);
        assert(!("card_id" in mp.remote) && !("summarized" in mp.remote));
        console.log("PASS hosted timeout, delayed search and recovery");
      } else {
        await buy(first, true);
        assert.equal(mp.remote.card_id, null);
        assert.equal(mp.remote.summarized.charged_quantity, 0);
      }
      await action("Cancelar solicitud", "cancel");
      assert.equal((await sub()).status, "cancelled");
      assert.equal((await sub()).settlementPending, true);
      await refresh();
      await plan("gratis");
      assert.equal((await sub()).settlementPending, true);
      await expect(choose(second)).toBeDisabled();
      assert.equal(
        await post(
          { ...body, planId: second, monthlyClp: prices[second] },
          409,
        ),
        "BILLING_ALREADY_EXISTS",
      );
      assert.equal(mp.posts, 1);
      if (mp.accountRace) {
        assert(mp.raced);
        assert.equal(mp.remote.card_id, "");
        assert.equal(mp.remote.payment_method_id, "account_money");
        assert.equal(mp.remote.summarized.charged_quantity, 0);
        mp.charges.set(mp.remote.id, mp.hidden);
        await refresh();
        await plan(first);
        assert.equal((await sub()).settlementPending, true);
        mp.remote.summarized.charged_quantity = 1;
        await refresh();
        const paid = await sub();
        assert.equal(paid.status, "cancelled");
        assert.equal(paid.periods[71].state, "approved");
        assert.equal(paid.settlementPending, false);
        await plan(first);
      }
      assert.deepEqual(issues, []);
      assert.deepEqual(blocked, []);
      console.log(
        "PASS N03",
        scenario,
        "POST",
        mp.posts,
        "status",
        (await sub()).status,
        "review",
        (await sub()).settlementPending,
        "paid",
        !!(await sub()).paidUntil,
      );
      return;
    }
    await buy(first, true);
    mp.remote.status = "authorized";
    mp.remote.card_id = "fixture-card";
    mp.charge(31, 27);
    mp.payments[31].transaction_amount = 1;
    await refresh();
    await plan("gratis");
    assert(!(await sub()).paidUntil);
    mp.payments[31].transaction_amount = prices[first];
    await webhook("payment", "31");
    await page.goto(origin + "/mi-negocio?tab=subscription");
    await plan(first);
    const hosted = await sub();
    assert.equal(hosted.periods[31].state, "approved");
    mp.charge(32, 0);
    await webhook("subscription_authorized_payment", "122");
    assert((await sub()).paidUntil > hosted.paidUntil);
    await action("Cancelar renovación", "cancel");
    mp.payments[31].status = "refunded";
    mp.payments[31].transaction_amount_refunded = prices[first];
    await webhook("payment", "31");
    assert.equal((await sub()).periods[31].state, "refunded");
    assert((await sub()).paidUntil);
    mp.payments[32].status = "charged_back";
    await webhook("payment", "32");
    assert.equal((await sub()).periods[32].state, "charged_back");
    await page.reload();
    await plan("gratis");
    console.log(
      "PASS hosted mismatch, payment, renewal, refund and chargeback",
    );
    Date.now = () => realNow() + 7400000;
    mp.card();
    await page.goto(origin + "/mi-negocio?tab=subscription");
    await plan("gratis");
    await buy(first, false, true);
    await expect(usage).toContainText("Cobro rechazado");
    assert.equal(
      await post({ ...body, token: mp.last }, 409),
      "BILLING_TOKEN_USED",
    );
    assert.equal(mp.posts, 2);
    const used = requests.length;
    await buy(first);
    assert.equal(requests.length, used + 1);
    console.log("PASS card rejection 422, retry and duplicate callback", first);
    async function webhook(
      type = "subscription_preapproval",
      id = mp.remote.id,
    ) {
      const rid = randomUUID(),
        ts = String(Date.now());
      const send = async (bad = false) => {
        const mac = createHmac("sha256", bad ? "invalid" : secret)
          .update("id:" + id + ";request-id:" + rid + ";ts:" + ts + ";")
          .digest("hex");

        return (
          await fetch(
            origin +
              "/api/auto/billing/webhook?type=" +
              type +
              "&data.id=" +
              id,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-signature": "ts=" + ts + ", v1=" + mac,
                "x-request-id": rid,
              },
              body: JSON.stringify({ type, data: { id } }),
              redirect: "error",
            },
          )
        ).status;
      };
      const count = async () =>
        (
          await query(
            "SELECT id FROM findi.auto_outbox WHERE payload->>'kind'='billing'",
          )
        ).rows.length;
      const n = await count();
      assert.equal(await send(true), 401);
      assert.equal(await count(), n);
      assert.equal(await send(), 200);
      assert.equal(await send(), 200);
      assert.equal(await count(), n + 1);
      assert.equal((await dispatchOutbox(service)).sent, 1);
    }
    mp.charge(2, 27);
    await webhook();
    const approved = await sub();
    assert.equal(approved.paymentState, "approved");
    assert(approved.paidUntil);
    await page.reload();
    await plan(first);
    mp.charge(3, 0);
    await webhook();
    const renewed = await sub();
    assert(renewed.paidUntil > approved.paidUntil);
    assert.equal(Object.keys(renewed.periods).length, 2);
    console.log(
      "PASS rejected charge, approval, renewal, signed duplicate and invalid events",
    );
    await action("Cancelar renovación", "cancel");
    assert.equal((await sub()).status, "cancelled");
    assert.equal((await sub()).paidUntil, renewed.paidUntil);
    await plan(first);
    await expect(choose(second)).toBeDisabled();
    const change = {
      ...body,
      planId: second,
      monthlyClp: prices[second],
      token: randomUUID(),
    };
    assert.equal(await post(change, 409), "BILLING_ALREADY_EXISTS");
    // Advance the backend entitlement clock only. Keep SQL rows and the browser clock intact.
    Date.now = () => Date.parse(renewed.paidUntil) + 1000;
    await page.reload();
    await plan("gratis");
    await page
      .getByText("Estado de suscripción actualizado.")
      .first()
      .waitFor();
    await buy(second);
    mp.charge(1, 1, "rejected");
    await refresh();
    await expect(usage).toContainText("Cobro rechazado");
    assert.equal((await sub()).paymentState, "rejected");
    await plan("gratis");
    mp.charge(4, 0);
    await refresh();
    await plan(second);
    assert.equal(
      (await data()).billingHistory.at(-1).remoteId,
      renewed.remoteId,
    );
    assert.equal((await sub()).paymentState, "approved");
    console.log("PASS cancel, change 409, expiration and switch", second);
    const activeBefore = await sub();
    mp.payments[3].status = "charged_back";
    await webhook("payment", "3");
    assert.equal(
      (await data()).billingHistory.at(-1).periods[3].state,
      "charged_back",
    );
    assert.deepEqual(await sub(), activeBefore);
    await page.reload();
    await plan(second);
    console.log("PASS archived reversal leaves current contract intact");
    await action("Cancelar renovación", "cancel");
    mp.payments[1].status = "authorized";
    Date.now = () => Date.parse(activeBefore.paidUntil) + 1000;
    await page.reload();
    await plan("gratis");
    await expect(usage).toContainText("Estamos comprobando si hubo cobros");
    await expect(choose(first)).toBeDisabled();
    const token = randomUUID();
    mp.issued.add(token);
    assert.equal(await post({ ...body, token }, 409), "BILLING_ALREADY_EXISTS");
    assert.equal((await sub()).settlementPending, true);
    mp.issued.delete(token);
    mp.payments[1].status = "rejected";
    await refresh();
    assert.equal((await sub()).settlementPending, false);
    await buy(first);
    console.log(
      "PASS disputed historical rejection blocks 409, verified rejection permits switch",
    );
    assert.deepEqual(
      requests,
      [400, 400, 409, 200, 422, 409, 200, 409, 200, 409, 200],
    );
    assert.equal(mp.posts, 5);
    assert.equal(mp.contracts.size, 4);
    assert.equal(
      [...mp.contracts.values()].filter((r) => r.status !== "cancelled").length,
      1,
    );
    const claims = (
      await query(
        "SELECT event_key FROM findi.auto_outbox WHERE payload->>'kind'='card-used'",
      )
    ).rows;
    assert.equal(claims.length, 4);
    assert(!JSON.stringify([claims, await data()]).includes(mp.last));
    assert.deepEqual(issues, []);
    assert.deepEqual(blocked, []);
  } finally {
    globalThis.Date = RealDate;
    console.log(
      "expected console codes",
      consoleCodes,
      "unexpected network/console",
      issues,
      blocked,
      "checkout HTTP",
      requests,
    );
    await ctx.close();
    active = undefined;
    listener.closeAllConnections();
    await db.close();
  }
}
try {
  for (const mobile of [false, true]) {
    console.log(mobile ? "mobile" : "desktop");
    for (const scenario of ["territories","business","absent", "explicit", "account_money", "main"]) {
      console.log("scenario", scenario);
      await run(mobile, scenario);
    }
  }
} catch (e) {
  console.error(
    e.name, e.message.split('\n')[0].slice(0,160),
    typeof e.actual === "number" ? e.actual : "",
    typeof e.expected === "number" ? e.expected : "",
    e.stack
      .split("\n")
      .filter((l) => l.includes("recurring-local.mjs"))
      .join("\n"),
  );
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 1000).unref();
} finally {
  await browser.close();
  listener.close();
}
