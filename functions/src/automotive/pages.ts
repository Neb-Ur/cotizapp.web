import { terms, legalVersion } from './terms.js';
import { readFileSync } from 'node:fs';
import { Router } from 'express';
import { AutoService } from './service.js';
import { SITE, slug } from './domain.js';
const escape = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
function shell(
  title: string,
  description: string,
  path: string,
  body: string,
  noindex = false,
  schema?: any,
  publicPilotInfo = false,
) {
  let html: string;
  try {
    html = readFileSync(
      new URL('../../assets/index.html', import.meta.url),
      'utf8',
    );
  } catch {
    html =
      '<!doctype html><html lang="es"><head><title>Trovio</title></head><body><app-root></app-root></body></html>';
  }
  html = html
    .replace(/<title>.*?<\/title>/s, `<title>${escape(title)} | Trovio</title>`)
    .replace(/<meta\s+name="description"[^>]*>/g, '')
    .replace(/<link\s+rel="canonical"[^>]*>/g, '')
    .replace(/<meta\s+property="og:[^"]*"[^>]*>/g, '')
    .replace(
      /<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g,
      '',
    );
  const head = (publicPilotInfo ? '<meta name="trovio-public-info" content="true">' : '') + `<meta name="description" content="${escape(description)}"><link rel="canonical" href="${SITE}${escape(path)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${SITE}${escape(path)}">${noindex ? '<meta name="robots" content="noindex,follow">' : ''}${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}`;
  return html
    .replace('</head>', head + '</head>')
    .replace(
      /<app-root[^>]*>[\s\S]*?<\/app-root>/,
      (_) => _.replace('</app-root>', '<main class="seo-content">'+body+'</main></app-root>'),
    );
}
export function publicPages(service: AutoService) {
  const router = Router();
  router.get(['/index.html', '/index.csr.html'], (_req, res) =>
    res.redirect(302, '/'),
  );
  router.get(
    ['/demo-repuestos', '/assets/demo-repuestos.html'],
    (_req, res) => {
      res.set('X-Robots-Tag', 'noindex, nofollow');
      res.set('Cache-Control', 'private, no-store');
      res
        .type('html')
        .send(
          readFileSync(
            new URL('../../assets/demo-repuestos.html', import.meta.url),
            'utf8',
          ),
        );
    },
  );
  router.get('/sitemap.xml', async (_req, res) => {
    try {
      const stores = (await service.stores()).filter((s) => !s.demo);
      const parts = (
        await service.pool.query(
          `${service.partSelect(true)} AND loc.locations IS NOT NULL AND coalesce((s.auto_profile->>'demo')::boolean,false)=false`,
        )
      ).rows;
      const donors = (
        await service.pool.query(
          `SELECT d.id,d.make,d.model,d.year FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id WHERE ${service.eligible()} AND d.state='publicado' AND coalesce((s.auto_profile->>'demo')::boolean,false)=false`,
        )
      ).rows;
      const urls = [
        '/',
        '/negocios',
        '/publicar-mi-negocio',
        ...stores.map((s) => `/negocios/${s.id}/${slug(s.name)}`),
        ...parts.map((p) => `/piezas/${p.id}/${slug(p.name)}`),
        ...donors.map(
          (d) => `/autos/${d.id}/${slug(`${d.make} ${d.model} ${d.year}`)}`,
        ),
      ];
      res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((p) => `<url><loc>${SITE}${escape(p)}</loc></url>`).join('')}</urlset>`,
        );
    } catch {
      res.status(503).send('Sitemap temporalmente no disponible');
    }
  });
  router.get('*', async (req, res) => {
    if (req.path.startsWith('/api/') || req.accepts('html') !== 'html')
      return res.status(404).end();
    let title = 'Repuestos y desarmadurías en Chile',
      description =
        'Encuentra piezas y autos donantes de negocios de Chile.',
      body =
        '<h1>Repuestos para tu auto en Chile</h1><p>Busca repuestos y contacta directamente al negocio.</p><a href="/buscar">Buscar repuestos</a>',
      noindex = false,
      status = 200,
      schema: any;
    let canonicalPath = req.path;
    try {
      const match = req.path.match(
        /^\/(piezas|autos|negocios)\/([^/]+)(?:\/[^/]+)?\/?$/,
      );
      if (match) {
        if (match[1] === 'piezas') {
          const p = await service.part(match[2]);
          noindex = p.store.demo;
          title = p.name;
          canonicalPath = `/piezas/${p.id}/${slug(p.name)}`;
          description = `${p.name}. ${p.condition}. ${p.store.name}, ${p.store.commune}, ${p.store.city}, ${p.store.region}. Confirma la aplicación con el negocio.`;
          body = `<h1>${escape(p.name)}</h1><p>${escape(description)}</p><p>${p.fromPrice?'Desde ':''}${p.price ? `$${p.price.toLocaleString('es-CL')}` : 'Consultar precio'}</p><p>${escape(p.details.description)}</p><a href="/negocios/${p.store.id}/${slug(p.store.name)}">${escape(p.store.name)}</a>`;
          schema = p.store.demo
            ? undefined
            : {
                '@context': 'https://schema.org',
                '@type': 'Product',
                name: p.name,
                description,
                sku: p.partNumber || p.id,
                ...(p.price && p.availability !== 'vendida'
                  ? {
                      offers: {
                        '@type': 'Offer',
                        priceCurrency: 'CLP',
                        price: p.price,
                        availability: 'https://schema.org/InStock',
                        url: SITE + canonicalPath,
                        seller: { '@type': 'Organization', name: p.store.name },
                      },
                    }
                  : {}),
              };
        }
        if (match[1] === 'autos') {
          const d = await service.donor(match[2]);
          noindex = d.store.demo;
          title = `${d.make} ${d.model} ${d.year} para repuestos`;
          canonicalPath = `/autos/${d.id}/${slug(`${d.make} ${d.model} ${d.year}`)}`;
          description = `Auto donante en ${d.store.name}. Consulta piezas publicadas y contacta al negocio.`;
          body = `<h1>${escape(title)}</h1><p>${escape(description)}</p><ul>${d.parts.map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a></li>`).join('')}</ul>`;
        }
        if (match[1] === 'negocios') {
          const s = await service.store(match[2]);
          noindex = s.demo;
          title = s.name;
          canonicalPath = `/negocios/${s.id}/${slug(s.name)}`;
          description = `${s.type === 'repuestera' ? 'Tienda de repuestos' : s.type === 'otros' ? 'Negocio de repuestos' : 'Desarmaduría'} en ${s.commune}, ${s.city}, ${s.region}.`;
          body = `<h1>${escape(s.name)}</h1><p>${escape(description)}</p><p>${escape(s.profile.address || s.city)}</p><ul>${s.inventory.items.map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a></li>`).join('')}</ul>`;
        }
      } else if (['/', '/buscar', '/repuestos'].includes(req.path)) {
        if (req.path !== '/') noindex = true;
        const catalog = await service.catalog({});
        body += `<ul>${catalog.items.map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a> — ${escape(p.store.name)}</li>`).join('')}</ul>`;
      } else if (req.path === '/negocios') {
        const stores = await service.stores();
        title = 'Negocios de repuestos publicados en Chile';
        body = `<h1>${title}</h1><ul>${stores.map((s) => `<li><a href="/negocios/${s.id}/${slug(s.name)}">${escape(s.name)}</a> — ${escape(s.commune)}, ${escape(s.city)}, ${escape(s.region)}</li>`).join('')}</ul>`;
      } else if (
        [
          '/publicar-mi-negocio',
          '/contacto',
          '/ayuda',
          '/terminos-condiciones',
          '/privacidad',
          '/preguntas-frecuentes',
          '/propiedad-intelectual',
        ].includes(req.path)
      ) {
        title =
          (
            {
              '/publicar-mi-negocio':
                'Publica tu desarmaduría o tienda de repuestos',
              '/contacto': 'Contacta a Trovio',
              '/ayuda': 'Ayuda de Trovio',
              '/terminos-condiciones': 'Términos de Trovio',
              '/privacidad': 'Privacidad en Trovio',
            } as any
          )[req.path] || 'Ayuda y condiciones de Trovio';
        body = `<h1>${escape(title)}</h1><p>${escape(description)}</p>`;
        if (req.path === '/terminos-condiciones')
          body = `<h1>Términos de Trovio</h1><p>Versión ${escape(legalVersion)}</p>` +
            terms.map(([heading, copy]) => `<h2>${escape(heading)}</h2><p>${escape(copy)}</p>`).join('') +
            '<a href="/contacto">Contacto y soporte</a>';
      } else if (
        /^\/(mi-lista|mis-solicitudes|mi-negocio\/cotizaciones|admin\/solicitudes)(\/|$)/.test(
          req.path,
        )
      ) {
        status = 410;
        noindex = true;
        title = 'Página retirada';
        body =
          '<h1>Página retirada</h1><p>Encuentra piezas y contacta directamente al negocio.</p><a href="/buscar">Buscar repuestos</a>';
      } else if (
        /^\/(sucursales|mi-negocio|admin|cuenta|login|registro|recuperar-clave|verificar-correo|invitacion)(\/|$)/.test(
          req.path,
        )
      ) {
        noindex = true;
        body =
          '<h1>Tu cuenta en Trovio</h1><p>Ingresa para consultar tus datos privados.</p>';
      } else {
        status =
          /^\/(maestros|ferreterias|dashboard\/maestro|dashboard\/ferreteria|productos|categorias|familias|marcas|cotizaciones)(\/|$)/.test(
            req.path,
          )
            ? 410
            : 404;
        noindex = true;
        title =
          status === 410
            ? 'La sección anterior fue retirada'
            : 'Página no encontrada';
        body = `<h1>${title}</h1><p>Trovio ahora conecta compradores con desarmadurías y tiendas de repuestos.</p><a href="/">Buscar repuestos</a><a href="/contacto">Solicitar acceso a información histórica</a>`;
      }
    } catch (e: any) {
      status = [400, 404].includes(e?.status) ? 404 : 503;
      noindex = true;
      title =
        status === 404
          ? 'Publicación no disponible'
          : 'Estamos preparando el catálogo';
      body = `<h1>${title}</h1><p>Vuelve a intentar o busca otra pieza.</p><a href="/buscar">Buscar repuestos</a>`;
    }
    if (noindex && !res.locals.pilotAccess)
      res.set('X-Robots-Tag', 'noindex,follow');
    res.set(
      'Cache-Control',
      noindex || res.locals.pilotAccess
        ? 'private, no-store'
        : 'public, max-age=0, s-maxage=30, must-revalidate',
    );
    res
      .status(status)
      .type('html')
      .send(
        shell(
          title,
          description,
          canonicalPath,
          body,
          noindex || !!res.locals.pilotAccess,
          schema,
          !!res.locals.publicPilotInfo,
        ),
      );
  });
  return router;
}
