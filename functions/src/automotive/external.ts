import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import ipaddr from 'ipaddr.js';
import { load } from 'cheerio';
import { CONDITIONS, id, problem, requireFields, text } from './domain.js';
import type { AutoService, Actor } from './service.js';

function url(input: unknown, origin?: string) {
  const u = URL.parse(String(input));
  if (
    !u ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) ||
    u.href.length > 2000 ||
    (origin && (origin !== u.origin || (u.pathname === '/' && !u.search)))
  )
    throw problem(
      'INVALID_URL',
      'Usa una URL HTTPS de la ficha en el dominio registrado.',
    );
  u.hash = '';
  return u;
}

// Pin the validated public address for the TLS request. Do not follow redirects.
async function html(u: URL) {
  const { address } = await lookup(u.hostname, { family: 4 });
  requireFields(
    ipaddr.parse(address).range() === 'unicast',
    'Dirección no permitida.',
  );
  return new Promise<string>((resolve, reject) => {
    const req = get(
      u,
      {
        agent: false,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        signal: AbortSignal.timeout(8500),
        headers: {
          Accept: 'text/html',
          'User-Agent': 'Trovio/1.0 (+https://trovio.cl)',
        },
      },
      (res) => {
        res.on('error', reject);
        if (
          res.statusCode !== 200 ||
          !res.headers['content-type']?.startsWith('text/html')
        ) {
          res.destroy();
          reject(Error());
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 2000000) res.destroy(Error());
          else chunks.push(chunk);
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString()));
      },
    );
    req.on('error', reject);
  });
}

export function extractProduct(body: string) {
  const $ = load(body);
  const meta = (key: string) =>
    $('meta[property="' + key + '"]')
      .first()
      .attr('content');
  let product: any;
  for (const node of $('script[type="application/ld+json"]').toArray()) {
    try {
      const items = [JSON.parse($(node).text())]
        .flat()
        .flatMap((x) => x?.['@graph'] ?? [x]);
      product = items.find((x) => [x?.['@type']].flat().includes('Product'));
      if (product) break;
    } catch {
      continue;
    }
  }
  const offer = [product?.offers].flat()[0];
  const currency = offer?.priceCurrency ?? meta('product:price:currency');
  const price = Number(offer?.price ?? meta('product:price:amount'));
  return {
    name: text(
      product?.name ||
        meta('og:title') ||
        $('h1').first().text() ||
        $('title').text(),
      160,
    ),
    price:
      currency === 'CLP' && Number.isInteger(price) && price > 0 ? price : null,
    partNumber: text(product?.mpn || product?.sku, 100),
    condition: String(offer?.itemCondition ?? product?.itemCondition).endsWith(
      '/NewCondition',
    )
      ? 'nuevo'
      : 'sin_informar',
  };
}

export const externalFrom = ` FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id WHERE s.active AND p.active`;
export function externalPart(p: any) {
  return {
    sourceType: 'external',
    externalUrl: p.url,
    id: p.id,
    name: p.name,
    price: p.price,
    condition: p.condition,
    partNumber: p.part_number,
    details: p.details,
    media: [],
    offers: [],
    donor: null,
    confirmedAt: p.updated_at,
    vehicle: {
      make: p.vehicle_make,
      model: p.vehicle_model,
      year: p.vehicle_year,
    },
    store: { id: p.store_id, name: p.shop },
    sponsored: false,
  };
}
export async function external(service: AutoService, a: Actor, b: any) {
  if (!a.admin)
    problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
  if (b.action === 'list')
    return (
      await service.pool.query(
        `SELECT s.*,count(p.id)::int total FROM findi.external_stores s LEFT JOIN findi.external_parts p ON p.store_id=s.id GROUP BY s.id ORDER BY s.name`,
      )
    ).rows;
  if (b.action === 'inventory')
    return (
      await service.pool.query(
        'SELECT * FROM findi.external_parts WHERE store_id=$1 ORDER BY updated_at DESC,id LIMIT 51 OFFSET $2',
        [id(b.storeId), Math.max(0, parseInt(b.offset) || 0)],
      )
    ).rows;
  if (b.action === 'preview') {
    const s = await service.one(
      'SELECT origin FROM findi.external_stores WHERE id=$1',
      [id(b.storeId)],
    );
    requireFields(s);
    const u = url(b.url, s.origin);
    try {
      return { ...extractProduct(await html(u)), url: u.href };
    } catch {
      throw problem(
        'READ_FAILED',
        'No se pudo leer la ficha. Revisa la URL final o completa los datos manualmente.',
      );
    }
  }
  return service.tx(async (c) => {
    if (b.action === 'store') {
      const name = text(b.name, 100);
      requireFields(
        name && typeof b.active === 'boolean',
        'Indica el nombre de la tienda.',
      );
      const store = b.id
        ? await service.one(
            'UPDATE findi.external_stores SET name=$2,active=$3 WHERE id=$1 RETURNING *',
            [id(b.id), name, b.active],
            c,
          )
        : await service.one(
            'INSERT INTO findi.external_stores(name,origin,active) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',
            [name, url(b.origin).origin, b.active],
            c,
          );
      requireFields(
        store,
        'El dominio ya está registrado o la tienda no existe.',
      );
      await service.audit(a, 'external_store', store.id, name, c);
      return store;
    }
    if (b.action === 'visibility') {
      requireFields(typeof b.active === 'boolean');
      const p = await service.one(
        'UPDATE findi.external_parts SET active=$2 WHERE id=$1 RETURNING id',
        [id(b.id), b.active],
        c,
      );
      requireFields(p);
      await service.audit(a, 'external_visibility', p.id, String(b.active), c);
      return p;
    }
    requireFields(
      b.action === 'import' &&
        Array.isArray(b.rows) &&
        b.rows.length > 0 &&
        b.rows.length <= 100,
      'Importa entre 1 y 100 fichas.',
    );
    const s = await service.one(
      'SELECT * FROM findi.external_stores WHERE id=$1 FOR SHARE',
      [id(b.storeId)],
      c,
    );
    requireFields(s, 'Selecciona una tienda.');
    const seen = new Set<string>();
    for (const [i, r] of b.rows.entries()) {
      const msg = 'Fila ' + (i + 1) + ': ';
      let link: string;
      try {
        link = url(r?.url, s.origin).href;
      } catch {
        throw problem(
          'INVALID_URL',
          msg + 'revisa el enlace a la ficha y el dominio.',
        );
      }
      requireFields(!seen.has(link), msg + 'URL repetida.');
      seen.add(link);
      const name = text(r.name, 160),
        price = Number(r.price || 0),
        year = Number(r.year || 0),
        condition = r.condition || 'sin_informar';
      requireFields(
        name &&
          (!r.price ||
            (/^\d+$/.test(String(r.price)) &&
              price > 0 &&
              price <= 2000000000)) &&
          (!r.year ||
            (Number.isInteger(year) &&
              year >= 1886 &&
              year <= new Date().getFullYear() + 1)) &&
          [...CONDITIONS, 'sin_informar'].includes(condition),
        msg + 'revisa nombre, precio CLP, año y condición.',
      );
      await c.query(
        `INSERT INTO findi.external_parts(store_id,url,name,price,condition,part_number,vehicle_make,vehicle_model,vehicle_year,details)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(url) DO UPDATE SET name=excluded.name,price=excluded.price,condition=excluded.condition,part_number=excluded.part_number,vehicle_make=excluded.vehicle_make,vehicle_model=excluded.vehicle_model,vehicle_year=excluded.vehicle_year,details=excluded.details,updated_at=now()`,
        [
          s.id,
          link,
          name,
          price || null,
          condition,
          text(r.partNumber, 100),
          text(r.make, 80),
          text(r.model, 100),
          year || null,
          { description: text(r.description, 1200) },
        ],
      );
    }
    await service.audit(a, 'external_import', s.id, String(seen.size), c);
    return { count: seen.size };
  });
}
