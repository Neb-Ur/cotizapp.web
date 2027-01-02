import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const origin = "https://trovio.cl";
const mime = {
  js: /^(text|application)\/javascript$/i,
  css: /^text\/css$/i,
  woff2: /^font\/woff2$/i,
  svg: /^image\/svg\+xml$/i,
  png: /^image\/png$/i,
};

export async function checkPublicSeo(base = origin) {
  async function read(url, type) {
    assert.equal(url.origin, new URL(base).origin);
    const response = await fetch(url, {
      credentials: "omit",
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 200, url.pathname);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.doesNotMatch(response.headers.get("x-robots-tag") || "", /noindex/i);
    assert.match(response.headers.get("content-type")?.split(";")[0] || "", type, url.pathname);
    const bytes = await response.arrayBuffer();
    assert.ok(bytes.byteLength > 0, url.pathname);
    return bytes;
  }
  const home = new URL("/", base);
  const html = new JSDOM(await read(home, /^text\/html$/i), { url: home.href }).window.document;
  assert.equal(html.querySelectorAll('link[rel="canonical"]').length, 1);
  assert.equal(html.querySelector('link[rel="canonical"]').href, origin + "/");
  assert.doesNotMatch(html.querySelector('meta[name="robots"]')?.content || "", /noindex/i);
  assert.ok(html.querySelector("main h1")?.textContent.trim());
  const assets = new Set();
  for (const el of html.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="preload"], link[rel="modulepreload"], link[rel~="icon"], link[rel="apple-touch-icon"], img[src]')) {
    const url = new URL(el.src || el.href);
    if (url.origin === home.origin && !assets.has(url.href)) {
      const type = mime[url.pathname.split(".").pop()];
      if (!type) continue;
      await read(url, type);
      assets.add(url.href);
    }
  }
  assert.ok(assets.size && html.querySelector("script[src]"));
  const xml = new JSDOM(await read(new URL("/sitemap.xml", base), /^application\/xml$/i), {
    contentType: "application/xml",
  }).window.document;
  assert.equal(xml.documentElement.localName, "urlset");
  assert.equal(xml.documentElement.namespaceURI, "http://www.sitemaps.org/schemas/sitemap/0.9");
  const urls = [...xml.querySelectorAll("url > loc")].map((node) => node.textContent);
  assert.ok(urls.includes(origin + "/"));
  assert.equal(new Set(urls).size, urls.length);
  for (const value of urls) {
    const url = new URL(value);
    assert.equal(url.origin, origin);
    assert.equal(url.search + url.hash, "");
    assert.match(url.pathname, /^\/(?:$|negocios(?:\/[^/]+\/[^/]+)?$|(?:piezas|autos)\/[^/]+\/[^/]+$|(?:publicar-mi-negocio|publicidad|ayuda|contacto|privacidad|terminos-condiciones|propiedad-intelectual)$)/);
  }
  console.log(`Anonymous GET checks passed for home, ${assets.size} assets and XML with ${urls.length} unique URLs.`);
  return { splash: !!html.querySelector(".startup-loading") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { splash } = await checkPublicSeo();
  console.log("Startup overlay present:", splash);
}
