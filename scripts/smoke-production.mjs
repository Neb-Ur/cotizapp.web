import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from "node:assert/strict";
import { placeholderLabel } from "../functions/lib/automotive/public-meta.js";
const canonical = "https://trovio.cl";
const base = process.env.PRODUCTION_URL || canonical;
let cookie = "";
async function get(path, method = "GET") {
  const response = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: {
      Accept: "text/html, application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    signal: AbortSignal.timeout(45000),
  });
  return {
    status: response.status,
    body: await response.text(),
    headers: response.headers,
  };
}
if (
  process.env.GITHUB_ACTIONS ||
  process.env.TROVIO_PILOT_CODE ||
  process.env.TROVIO_LOCAL_DEPLOY === "1"
) {
  const configFile = new URL('../functions/.env', import.meta.url);
  const accessMode = process.env.TROVIO_PRIVATE_ACCESS ??
    (existsSync(configFile) ? parseEnv(readFileSync(configFile, 'utf8')).TROVIO_PRIVATE_ACCESS : 'true');
  if (accessMode === 'false') {
    for (const path of ['/', '/buscar', '/api/auto/catalog']) {
      const response = await get(path);
      assert.equal(response.status, 200, path + ' public');
      assert.doesNotMatch(response.body, /PILOT_ACCESS_REQUIRED|Acceso privado/);
    }
    const { checkPublicSeo } = await import('./check-public-seo.mjs');
    assert.equal((await checkPublicSeo(base)).splash, false, 'Public HTML visible before Angular');
    for (const path of ['/api/auto/account', '/api/auto/inventory', '/api/auto/admin'])
      assert.equal((await get(path)).status, 401, path + ' still requires authentication');
    console.log('Production public access verified; private APIs remain protected.');
  } else {
    const config = process.env.TROVIO_PILOT_CODE
      ? { code: process.env.TROVIO_PILOT_CODE }
      : await (async () => {
          const { cloudAuth, secretValue } =
            await import("../functions/scripts/lib/sql-cloud.mjs");
          return JSON.parse(
            await secretValue(await cloudAuth(), "TROVIO_PILOT_GATE"),
          );
        })();
    for (const path of [
      "/",
      "/index.html",
      "/index.csr.html",
      "/mi-negocio",
      "/negocios",
      "/demo-repuestos",
      "/api/auto/catalog",
      "/sitemap.xml",
    ]) {
      const response = await get(path);
      assert.equal(response.status, 403, path + " gated");
      assert.match(response.headers.get("cache-control") || "", /no-store/);
    }
    for (const path of ["/privacidad", "/contacto", "/terminos-condiciones"]) {
      const page = await get(path);
      assert.equal(page.status, 200, path);
      assert.match(page.headers.get("x-robots-tag") || "", /noindex/);
      assert.doesNotMatch(page.body, /Acceso privado|Suscripción y cobro anticipado/);
    }
    const unlock = await fetch(base + "/api/pilot-access", {
      method: "POST",
      redirect: "manual",
      body: new URLSearchParams({ code: config.code, next: "/" }),
      signal: AbortSignal.timeout(45000),
    });
    assert.equal(unlock.status, 303, "valid access code");
    const session = unlock.headers.get("set-cookie") || "";
    if (!session.startsWith("__session="))
      throw new Error("Access cookie missing");
    cookie = session.split(";")[0];
    console.log("Production pilot access enforced on documents and APIs.");
  }
}
for (const path of [
  "/",
  "/buscar",
  "/repuestos",
  "/negocios",
  "/publicar-mi-negocio",
  "/contacto",
  "/ayuda",
  "/terminos-condiciones",
  "/privacidad",
]) {
  const r = await get(path);
  assert.equal(r.status, 200, path);
  assert.match(r.body, /<app-root/);
  if (path === "/terminos-condiciones") {
    assert.match(r.body, /Marcha blanca gratuita/);
    assert.match(r.body, /Límites y búsqueda/);
  }
  if (path === "/publicar-mi-negocio")
    assert.doesNotMatch(r.body, /<seller-plans|Planes para vendedores/);
  assert.ok(r.body.includes(`href="${canonical}${path}"`), path + " canonical");
}
const plansSeen = await fetch(base + "/api/auto/business/plans-seen", {
  method: "POST",
  headers: cookie ? { Cookie: cookie } : {},
  signal: AbortSignal.timeout(45000),
});
assert.equal(plansSeen.status, 401, "Only an authenticated owner can acknowledge plans");
const noConsent = await fetch(base + "/api/auto/traffic", {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
  body: JSON.stringify({ page: "inicio", consent: false }),
  signal: AbortSignal.timeout(45000),
});
assert.equal(noConsent.status, 400, "A visit without consent must be rejected");
const health = await get("/api/health");
assert.equal(health.status, 200);
if (process.env.TROVIO_LOCAL_DEPLOY === "1")
  assert.equal(JSON.parse(health.body).data.release, process.env.GITHUB_SHA);
assert.equal(JSON.parse(health.body).data.catalogSchema, "automotive-mvp-v2");
const config = await get("/api/auto/config");
assert.equal(config.status, 200);
const options = JSON.parse(config.body).data;
assert.equal(options.version, "automotive-mvp-v2");
assert.equal(options.businessMonthlyClp, undefined);
assert.equal(options.sellerPlans[0].available, true);
assert.deepEqual(
  options.sellerPlans.map((p) => [
    p.id,
    p.monthlyClp,
    p.activeLimit,
    p.donorLimit,
    p.photoLimit,
    p.featuredLimit,
    p.homepage,
    p.statsDays,
    p.advancedStats,
  ]),
  [
    ["gratis", 0, 100, 5, 1, 0, false, 7, false],
  ],
);
const showcase = await get("/api/auto/catalog?showcase=1");
assert.equal(showcase.status, 200);
const featured = JSON.parse(showcase.body).data.items;
assert.ok(featured.length <= 4 && featured.every((p) => p.featured === true));
assert.equal(new Set(options.territories.map(t=>t.region)).size,16);
assert.equal(new Set(options.communes).size,346);
assert.ok(options.territories.some(t=>t.region==="La Araucanía"&&t.commune==="Temuco"&&t.cities.includes("Labranza")));
assert.ok(options.makes.includes("Toyota"));
assert.ok(
  options.vehicles.some((v) => v.make === "Toyota" && v.model === "Yaris"),
);
for (const query of [
  "region=La%20Araucan%C3%ADa&city=Labranza&commune=Temuco",
  "condition=con_detalles&make=Toyota&model=Yaris&year=2014",
  "minPrice=0&maxPrice=100000&commune=Maip%C3%BA&sort=price_desc",
]) {
  const filtered = await get("/api/auto/catalog?" + query);
  assert.equal(filtered.status, 200);
  assert.ok(Array.isArray(JSON.parse(filtered.body).data.items));
}
const invalidRange = await get(
  "/api/auto/catalog?minPrice=90000&maxPrice=80000",
);
assert.equal(invalidRange.status, 400);
const retired = await get("/api/auto/invitation?token=retired");
assert.equal(retired.status, 410);
const catalog = await get("/api/auto/catalog");
assert.equal(catalog.status, 200);
const {items,rotation} = JSON.parse(catalog.body).data;
assert.match(rotation,/^\d{13}-[a-f0-9-]+$/);
assert.ok(items.filter(p=>p.sponsored).length<=4);
assert.ok(items.every((p,i)=>typeof p.sponsored==="boolean" && (!p.sponsored || (p.featured && i<20))));
assert.ok(featured.every(p=>p.sponsored===true));
assert.ok(Array.isArray(items));
assert.ok(!options.sellerPlans.some(p=>p.id==='business'&&p.available));
for(const p of items){
  if(p.sourceType==='external'){
    const link=new URL(p.externalUrl);
    assert.equal(link.protocol,'https:');
    assert.ok(p.store.name && !p.sponsored && !p.donor);
    assert.equal(p.offers.length,0);
    for(const photo of p.media) if(photo.url.startsWith('https://'))assert.equal(new URL(photo.url).origin,link.origin);
    else assert.match(photo.url,/^\/api\/auto\/external-photos\/[a-f0-9-]+$/);
    continue;
  }
  assert.equal(p.sourceType,'trovio');
  assert.ok(p.store.emailVerified && typeof p.store.verified === "boolean" && (!p.store.verified || p.store.profile.verificationMethod));
  assert.ok(p.offers.length>0);
  assert.ok(p.offers.every(o=>o.stock>0&&!('user_id' in o)));
}
const stores = await get("/api/auto/stores");
assert.equal(stores.status, 200);
assert.ok(
  JSON.parse(stores.body).data.every(
    (s) => s.emailVerified && typeof s.verified === "boolean" && (!s.verified || s.profile.verificationMethod) && ["desarmaduria", "repuestera", "otros"].includes(s.type),
  ),
);
const sitemap = await get("/sitemap.xml");
assert.equal(sitemap.status, 200);
assert.doesNotMatch(
  sitemap.body,
  /\/(ferreterias|maestros|productos|categorias|familias)\//,
);
if (items[0]) {
  const p = items[0];
  const detail = await get("/api/auto/parts/" + p.id);
  assert.equal(detail.status, 200);
  const slug = p.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const page = await get(`/piezas/${p.id}/${slug}`);
  assert.equal(page.status, 200);
  if (
    p.store.demo ||
    placeholderLabel(p.store.name) ||
    placeholderLabel(p.name) ||
    p.availability !== "disponible"
  ) {
    assert.match(page.headers.get("x-robots-tag") || "", /noindex/);
    assert.ok(!sitemap.body.includes(`/piezas/${p.id}/`));
  } else {
    assert.match(page.body, /application\/ld\+json/);
    assert.ok(sitemap.body.includes(`/piezas/${p.id}/`));
  }
}
for (const path of [
  "/maestros",
  "/ferreterias",
  "/productos/catalogo-anterior",
]) {
  const r = await get(path);
  assert.equal(r.status, 410, path);
  assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
}
for (const path of [
  "/ruta-que-no-existe-qa",
  "/piezas/10000000-0000-4000-8000-000000000000/no-existe",
]) {
  const r = await get(path);
  assert.equal(r.status, 404, path);
}
for (const path of ["/mi-negocio", "/cuenta", "/admin"]) {
  const r = await get(path);
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
}
// Rejected requests only. Never initiate a real account action in production.
for (const [action, status] of [
  ["verify-email", 401],
  ["correct-email", 410],
  ["reset-password", 400],
]) {
  const response = await get("/api/auto/account/" + action, "POST");
  assert.equal(response.status, status, action);
}
for (const path of [
  "/api/auto/inventory/contexts",
  "/api/auto/inventory/stock",
  "/api/auto/inventory/branches",
  "/api/auto/inventory",
  "/api/auto/inventory/statistics",
  "/api/auto/admin/traffic",
  "/api/auto/admin/support",
  "/api/auto/admin/ratings",
  "/api/auto/ratings/mine",
  "/api/auto/inventory/ratings",
  "/api/auto/inventory/verification",
  "/api/auto/admin/verifications",
  "/api/auto/profile-images",
  "/api/auto/admin",
]) {
  const r = await get(path);
  assert.equal(r.status, 401, path);
}
for (const path of [
  "/mi-lista",
  "/mis-solicitudes",
  "/mi-negocio/cotizaciones/retirada",
  "/admin/solicitudes/retirada",
  "/api/auto/quotes",
  "/api/auto/inbox",
  "/api/maestros/qa/proyectos",
  "/api/productos-maestro",
  "/api/ferreterias",
]) {
  const r = await get(path);
  assert.equal(r.status, 410, path);
}
console.log(
  `Production verified: automotive schema, public catalog (${items.length} current results), canonical pages, sitemap, retired domain, private routes and anonymous-write boundaries.`,
);
