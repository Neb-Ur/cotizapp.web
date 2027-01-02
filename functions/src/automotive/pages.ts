import { catalogOpening, descriptions, placeholderLabel } from './public-meta.js';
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
let template: string | undefined;
function initialContent(body: string) {
  if (body.startsWith(catalogOpening))
    return `<header class="site-header"><div class="container header-row"><a href="/" class="wordmark"><img width="44" height="44" alt="" src="/assets/trovio-mark.svg?v=3">Trovio</a></div></header><main>${body}</main>`;
  return `<main class="seo-content" style="overflow-wrap:anywhere">${body}</main>`;
}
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
    html = template ??= readFileSync(
      new URL('../../assets/index.html', import.meta.url),
      'utf8',
    );
  } catch {
    html =
      '<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Trovio</title></head><body><app-root></app-root></body></html>';
  }
  html = html
    .replace(/<title>.*?<\/title>/s, () => `<title>${escape(title)} | Trovio</title>`)
    .replace(/<meta\s+name="description"[^>]*>/g, '')
    .replace(/<link\s+rel="canonical"[^>]*>/g, '')
    .replace(/<meta\s+property="og:(title|description|url)"[^>]*>/g, '')
    .replace(
      /<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g,
      '',
    );
  const head = (publicPilotInfo ? '<meta name="trovio-public-info" content="true">' : '') + `<meta name="description" content="${escape(description)}"><link rel="canonical" href="${SITE}${escape(path)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${SITE}${escape(path)}">${noindex ? '<meta name="robots" content="noindex,follow">' : ''}${schema ? `<script data-page="${escape(path)}" type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}`;
  return html
    .replace('</head>', () => head + '</head>')
    .replace(
      /<app-root[^>]*>[\s\S]*?<\/app-root>/,
      () => `<app-root>${initialContent(body)}</app-root>`,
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
      const stores = (await service.stores()).filter((s) => !s.demo && !placeholderLabel(s.name));
      const storeIds = new Set(stores.map((store) => store.id));
      const parts = (
        await service.pool.query(
          `${service.partSelect(true, 'true', 'p.id,p.name,p.store_id')} AND loc.locations IS NOT NULL AND coalesce((s.auto_profile->>'demo')::boolean,false)=false`,
        )
      ).rows;
      const donors = (
        await service.pool.query(
          `SELECT d.id,d.store_id,d.make,d.model,d.year FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id WHERE ${service.eligible()} AND ${service.publicDonorCondition()} AND coalesce((s.auto_profile->>'demo')::boolean,false)=false`,
        )
      ).rows;
      const urls = [
        ...Object.keys(descriptions),
        ...stores.map((s) => `/negocios/${s.id}/${slug(s.name)}`),
        ...parts.filter((p) => storeIds.has(p.store_id) && !placeholderLabel(p.name)).map((p) => `/piezas/${p.id}/${slug(p.name)}`),
        ...donors.filter((d) => storeIds.has(d.store_id)).map(
          (d) => `/autos/${d.id}/${slug(`${d.make} ${d.model} ${d.year}`)}`,
        ),
      ];
      if (!res.locals.pilotAccess)
        res.set('Cache-Control', 'public, max-age=0, s-maxage=60, must-revalidate');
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
      body = '',
      noindex = false,
      status = 200,
      schema: any;
    let canonicalPath = req.path === '/preguntas-frecuentes' ? '/ayuda' : req.path;
    description = descriptions[canonicalPath] || description;
    try {
      const match = req.path.match(
        /^\/(piezas|autos|negocios)\/([^/]+)(?:\/[^/]+)?\/?$/,
      );
      if (match) {
        if (match[1] === 'piezas') {
          const p = await service.part(match[2]);
          if ('externalUrl' in p) {
            noindex = true;
            title = p.name;
            canonicalPath = `/piezas/${p.id}/${slug(p.name)}`;
            description = `${p.name}. Confirma precio y disponibilidad en ${p.store.name}.`;
            body = `<h1>${escape(p.name)}</h1><p>${escape(description)}</p><a rel="nofollow noreferrer" href="${escape(p.externalUrl)}">Ver en ${escape(p.store.name)}</a>`;
          } else {
          noindex = p.store.demo || placeholderLabel(p.store.name) || placeholderLabel(p.name);
          title = p.name;
          canonicalPath = `/piezas/${p.id}/${slug(p.name)}`;
          description = `${p.name}. ${p.details.usage && p.condition !== 'nuevo' ? p.details.usage + '. ' : ''}${p.condition.replaceAll('_', ' ')}. ${p.store.name}, ${p.store.commune}, ${p.store.city}, ${p.store.region}. Confirma la aplicación con el negocio.`;
          body = `<h1>${escape(p.name)}</h1><p>${escape(description)}</p><p>${p.fromPrice?'Desde ':''}${p.price ? `$${p.price.toLocaleString('es-CL')}` : 'Consultar precio'}</p><p>${escape(p.details.description)}</p><a href="/negocios/${escape(p.store.id)}/${slug(p.store.name)}">${escape(p.store.name)}</a>`;
          if (p.availability !== 'disponible') {
            noindex = true;
            body += '<p>Sin disponibilidad confirmada.</p>';
          }
          schema = noindex
            ? undefined
            : {
                '@context': 'https://schema.org',
                '@type': 'Product',
                name: p.name,
                description,
                sku: p.id,
                url: SITE + canonicalPath,
                ...(p.price > 0 && !p.fromPrice && p.stock > 0 && p.availability === 'disponible'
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
          }
        if (match[1] === 'autos') {
          const d = await service.donor(match[2]);
          noindex = d.store.demo || placeholderLabel(d.store.name);
          title = `${d.make} ${d.model} ${d.year} para repuestos`;
          canonicalPath = `/autos/${d.id}/${slug(`${d.make} ${d.model} ${d.year}`)}`;
          description = `Auto donante en ${d.store.name}. Consulta piezas publicadas y contacta al negocio.`;
          body = `<h1>${escape(title)}</h1><p>${escape(description)}</p><a href="/negocios/${escape(d.store.id)}/${slug(d.store.name)}">${escape(d.store.name)}</a><ul>${d.parts.filter((p) => !placeholderLabel(p.name)).map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a></li>`).join('')}</ul>`;
        }
        if (match[1] === 'negocios') {
          const s = await service.store(match[2]);
          noindex = s.demo || placeholderLabel(s.name);
          title = s.name;
          canonicalPath = `/negocios/${s.id}/${slug(s.name)}`;
          description = `${s.type === 'repuestera' ? 'Tienda de repuestos' : s.type === 'otros' ? 'Negocio de repuestos' : 'Desarmaduría'} en ${s.commune}, ${s.city}, ${s.region}.`;
          body = `<h1>${escape(s.name)}</h1><p>${escape(description)}</p><p>${escape(s.profile.address || s.city)}</p><ul>${s.inventory.items.filter((p) => !placeholderLabel(p.name)).map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a></li>`).join('')}</ul>`;
          if (s.inventory.donors?.length) {
            body += '<h2>Autos donantes</h2><ul>' + s.inventory.donors.map((d) => {
              const label = `${d.make} ${d.model} ${d.year}`;
              return `<li><a href="/autos/${escape(d.id)}/${slug(label)}">${escape(label)}</a></li>`;
            }).join('') + '</ul>';
          }
        }
      } else if (['/', '/buscar', '/repuestos'].includes(req.path)) {
        if (req.path !== '/') {
          noindex = true;
          title = 'Busca repuestos para tu auto';
        } else schema = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Trovio', url: SITE + '/' };
        body = catalogOpening + `<div class="container section"><a href="/buscar">Buscar repuestos</a> · <a href="/negocios">Ver negocios</a>`;
        const catalog = await service.catalog(req.path === '/' ? {} : req.query);
        body += `<ul>${catalog.items.filter((p) => !p.store.demo && !placeholderLabel(p.store.name) && !placeholderLabel(p.name)).map((p: any) => `<li><a href="/piezas/${p.id}/${slug(p.name)}">${escape(p.name)}</a> — ${escape(p.store.name)}</li>`).join('')}</ul>`;
        const cars = catalog.donors.filter(d => !d.demo && !placeholderLabel(d.business_name));
        if (cars.length && !req.query.donorId) {
          body += '<h2>Autos en desarme</h2><ul>' + cars.map(d => {
            const label = `${d.make} ${d.model} ${d.year}`;
            return `<li><a href="/autos/${escape(d.id)}/${slug(label)}">${escape(label)}</a> — ${escape(d.business_name)}</li>`;
          }).join('') + '</ul>';
        }
        body += '</div>';
      } else if (req.path === '/negocios') {
        const stores = await service.stores();
        title = 'Tiendas de repuestos y desarmadurías en Chile';
        body = `<h1>${title}</h1><p>${escape(description)}</p><ul>${stores.filter((s) => !s.demo && !placeholderLabel(s.name)).map((s) => `<li><a href="/negocios/${escape(s.id)}/${slug(s.name)}">${escape(s.name)}</a> — ${escape(s.commune)}, ${escape(s.city)}, ${escape(s.region)}</li>`).join('')}</ul>`;
      } else if (
        [
          '/publicidad',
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
              '/publicidad':'Anuncia tu negocio en Trovio',
              '/publicar-mi-negocio':
                'Publica tu desarmaduría o tienda de repuestos',
              '/contacto': 'Contacto y soporte',
              '/propiedad-intelectual': 'Fotos y derechos de contenido',
              '/ayuda': 'Cómo encontrar repuestos',
              '/terminos-condiciones': 'Términos y condiciones',
              '/privacidad': 'Privacidad y datos personales',
            } as any
          )[canonicalPath] || 'Ayuda y condiciones de Trovio';
        body = `<h1>${escape(title)}</h1><p>${escape(description)}</p>`;
        if (canonicalPath === '/ayuda')
          body += '<h2>¿Qué hago si no encuentro la pieza?</h2><p>Busca en el <a href="/negocios">directorio de negocios</a> y pregunta por teléfono o WhatsApp.</p>';
        if (req.path === '/publicar-mi-negocio')
          body += '<a href="/registro">Registrar mi negocio</a>';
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
    if (!noindex && !res.locals.publicPilotInfo)
      body += '<nav aria-label="Trovio"><a href="/">Repuestos</a> · <a href="/negocios">Desarmadurías y tiendas</a> · <a href="/publicar-mi-negocio">Publicar mi negocio</a> · <a href="/ayuda">Ayuda</a> · <a href="/contacto">Contacto</a></nav>';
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
          noindex ? undefined : schema,
          !!res.locals.publicPilotInfo,
        ),
      );
  });
  return router;
}
