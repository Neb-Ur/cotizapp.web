import {catalogYears,yearLabel} from './catalog-fields.js';
import { prepareProductImage } from '../services/image-storage.service.js';
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import ipaddr from 'ipaddr.js';
import { load } from 'cheerio';
import { CONDITIONS, id, problem, requireFields, text } from './domain.js';
import type { AutoService, Actor } from './service.js';

export function url(input: unknown, origin?: string) {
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
export async function readSource(u: URL, image = false, xml = false) {
  const { address } = await lookup(u.hostname, { family: 4 });
  requireFields(
    ipaddr.parse(address).range() === 'unicast',
    'Dirección no permitida.',
  );
  return new Promise<{ data: Buffer; type: string }>((resolve, reject) => {
    const req = get(
      u,
      {
        agent: false,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        signal: AbortSignal.timeout(8500),
        headers: {
          Accept: xml
            ? 'application/xml,text/xml'
            : image
              ? 'image/webp,image/jpeg,image/png,image/avif'
              : 'text/html',
          'User-Agent': 'Trovio/1.0 (+https://trovio.cl)',
        },
      },
      (res) => {
        res.on('error', reject);
        if (
          res.statusCode !== 200 ||
          (!xml &&
            !res.headers['content-type']?.startsWith(
              image ? 'image/' : 'text/html',
            ))
        ) {
          res.destroy();
          reject(Object.assign(Error(), { status: res.statusCode }));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > (image ? 8388608 : 2000000)) res.destroy(Error());
          else chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({
            data: Buffer.concat(chunks),
            type: res.headers['content-type']!.split(';')[0].trim(),
          }),
        );
      },
    );
    req.on('error', reject);
  });
}

export function extractProduct(body: string, base?: URL) {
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
  const gallery = [
    ...[product?.image]
      .flat()
      .map((img) =>
        typeof img === 'string' ? img : (img?.contentUrl ?? img?.url),
      ),
    ...$('.woocommerce-product-gallery__image a')
      .map((_, el) => $(el).attr('href'))
      .get(),
    ...$('.pgal-main img, [itemprop="image"] img, img[itemprop="image"]')
      .map((_, el) => $(el).attr('data-src') || $(el).attr('src'))
      .get(),
  ];
  const images = new Set<string>();
  for (const raw of gallery.some(Boolean) ? gallery : [meta('og:image')]) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const candidate = url(new URL(raw, base).href);
      if (
        !/placeholder|no[-_]?image|sin[-_]?foto|(?:^|[/_-])logos?(?:[/_.-]|$)|[.]svg$/i.test(
          candidate.pathname,
        )
      )
        images.add(candidate.href);
    } catch {
      continue;
    }
    if (images.size >= 6) break;
  }
  const offer = [product?.offers].flat()[0];
  const currency = offer?.priceCurrency ?? meta('product:price:currency');
  const price = Number(offer?.price ?? meta('product:price:amount'));
  return {
    stock: String(offer?.availability ?? '')
      .split('/')
      .pop(),
    images: [...images],
    name: text(
      product?.name ||
        meta('og:title') ||
        $('h1').first().text() ||
        $('title').text(),
      160,
    ),
    price:
      currency === 'CLP' && Number.isInteger(price) && price > 0 ? price : null,
    sku: text(String(product?.sku ?? ''), 100),
    partNumber: text(product?.mpn || product?.sku, 100),
    condition: /(?:^|\/)NewCondition$/i.test(String(offer?.itemCondition ?? product?.itemCondition))
      ? 'nuevo'
      : 'sin_informar',
  };
}

export const externalFrom = ` FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id WHERE s.active AND p.active AND NOT p.sold_out`;
export function externalPart(p: any) {
  return {
    sourceType: 'external',
    externalUrl: p.url,
    id: p.id,
    name: p.name,
    price: p.price,
    condition: p.condition,
    partNumber: p.part_number,
    details: { description: p.details.description, partBrand:p.details.partBrand },
    media: !p.photos_enabled ? [] : p.details.imageUrls?.length
      ? p.details.imageUrls.map((url: string, index: number) => ({
          id: p.id + '-' + index,
          url,
          thumbnail_url: url,
          thumb: url,
        }))
      : (p.details.photos ?? []).map((id: string) => {
          const url = '/api/auto/external-photos/' + id;
          return {
            id,
            url,
            thumbnail_url: url + '/thumb',
            thumb: url + '/thumb',
          };
        }),
    offers: [],
    donor: null,
    confirmedAt: p.checked_at ?? p.updated_at,
    vehicle: {
      make: p.vehicle_make,
      model: p.vehicle_model,
      year: yearLabel(p.details.years) || p.vehicle_year,
    },
    store: { id: p.store_id, name: p.shop, locations:p.locations ?? [] },
    sponsored: false,
  };
}
export async function syncPhotos(
  service: AutoService,
  a: Actor | null,
  partId: string,
  sources?: string[],
) {
  const p = await service.one(
    'SELECT p.url,s.origin,s.photos_enabled FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id WHERE p.id=$1',
    [id(partId)],
  );
  requireFields(p, 'Producto desconocido.');
  if (!p.photos_enabled) return {count:0};
  const u = url(p.url, p.origin);
  const images =
    sources ?? extractProduct((await readSource(u)).data.toString(), u).images;
  const links: string[] = [];
  for (const src of images.slice(0, 6)) {
    try {
      const candidate = url(src, p.origin);
      const { data, type } = await readSource(candidate, true);
      const image = await prepareProductImage(data, type);
      if (image.width >= 100 && image.height >= 100) links.push(candidate.href);
    } catch {
      continue;
    }
  }
  if (!links.length) return { count: 0 };
  return service.tx(async (c) => {
    const previous = await service.one(
      'SELECT details FROM findi.external_parts WHERE id=$1 FOR UPDATE',
      [partId],
      c,
    );
    const policy = await service.one('SELECT s.photos_enabled FROM findi.external_stores s JOIN findi.external_parts p ON p.store_id=s.id WHERE p.id=$1 FOR SHARE OF s',[partId],c);
    if (!policy?.photos_enabled) return {count:0};
    if (
      links.length < images.length &&
      (previous.details.photos?.length || previous.details.imageUrls?.length)
    )
      return { count: 0 };
    await c.query(
      'UPDATE findi.external_parts SET details=details || $2::jsonb WHERE id=$1',
      [partId, JSON.stringify({ imageUrls: links })],
    );
    if (a)
      await service.audit(
        a,
        'external_photos',
        partId,
        String(links.length),
        c,
      );
    return { count: links.length };
  });
}

export function productLink(input: unknown, origin: string) {
  const u = url(input, origin);
  for (const key of [...u.searchParams.keys()])
    if (/^(utm_.*|fbclid|gclid)$/i.test(key)) u.searchParams.delete(key);
  return url(u.href, origin).href;
}

export async function external(service: AutoService, a: Actor, b: any) {
  if (!a.admin)
    problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
  if (b.action === 'runs')
    return (
      await service.pool.query(
        'SELECT * FROM findi.catalog_runs ORDER BY started DESC LIMIT 6',
      )
    ).rows;
  if (b.action === 'sync') {
    const shop = await service.one(
      "SELECT origin,photos_enabled FROM findi.external_stores WHERE id=$1 AND excluded_at IS NULL AND rights_status<>'rejected'",
      [id(b.id)],
    );
    requireFields(shop && typeof b.enabled === 'boolean');
    const sitemap = b.sitemap ? url(b.sitemap, shop.origin).href : null;
    await service.pool.query(
      'UPDATE findi.external_stores SET sync_enabled=$2,sitemap=$3,scanned_at=null WHERE id=$1',
      [b.id, b.enabled, sitemap],
    );
    await service.audit(a, 'catalog_sync', b.id, String(b.enabled));
    return { saved: true };
  }
  if (b.action === 'list')
    return (
      await service.pool.query(
        `SELECT s.*,count(p.id)::int total,count(p.id) FILTER (WHERE p.active AND NOT p.sold_out)::int eligible FROM findi.external_stores s LEFT JOIN findi.external_parts p ON p.store_id=s.id GROUP BY s.id ORDER BY s.name`,
      )
    ).rows;
  if (b.action === 'inventory')
    return (
      await service.pool.query(
        'SELECT * FROM findi.external_parts WHERE store_id=$1 ORDER BY updated_at DESC,id LIMIT 51 OFFSET $2',
        [id(b.storeId), Math.max(0, parseInt(b.offset) || 0)],
      )
    ).rows;
  if (b.action === 'legacyLinks' || b.action === 'convertLinks') {
    return service.tx(async (c) => {
      const product = await service.one(
        `SELECT p.details,s.origin FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id WHERE p.id=$1 AND s.photos_enabled FOR UPDATE OF p FOR SHARE OF s`,
        [id(b.id)],
        c,
      );
      requireFields(
        product?.details.photos?.length,
        'Esta ficha no tiene copias locales.',
      );
      const { rows } = await c.query(
        'SELECT id,source_url FROM findi.external_photos WHERE part_id=$1',
        [b.id],
      );
      const links = product.details.photos.map(
        (key: string) =>
          url(rows.find((r) => r.id === key)?.source_url, product.origin).href,
      );
      requireFields(
        rows.length === links.length &&
          (!product.details.imageUrls?.length ||
            JSON.stringify(links) ===
              JSON.stringify(product.details.imageUrls)),
        'Las fotos cambiaron. Conservamos las copias anteriores.',
      );
      if (b.action === 'legacyLinks') return { links };
      requireFields(
        JSON.stringify(b.links) === JSON.stringify(links),
        'Revisa las imágenes nuevamente.',
      );
      await c.query(
        "UPDATE findi.external_parts SET details=(details-'photos') || $2::jsonb WHERE id=$1",
        [b.id, JSON.stringify({ imageUrls: links })],
      );
      await c.query('DELETE FROM findi.external_photos WHERE part_id=$1', [
        b.id,
      ]);
      await service.audit(a, 'external_links', b.id, String(links.length), c);
      return { count: links.length };
    });
  }
  if (b.action === 'photos') {
    try {
      return await syncPhotos(service, a, b.id);
    } catch {
      throw problem(
        'PHOTO_READ_FAILED',
        'No se pudieron actualizar las fotos de la ficha.',
      );
    }
  }
  if (b.action === 'preview') {
    const s = await service.one(
      "SELECT origin,photos_enabled FROM findi.external_stores WHERE id=$1 AND excluded_at IS NULL AND rights_status<>'rejected'",
      [id(b.storeId)],
    );
    requireFields(s);
    const u = url(b.url, s.origin);
    try {
      const product = extractProduct((await readSource(u)).data.toString(), u);
      return {
        ...product, images: s.photos_enabled ? product.images : [],
        url: u.href,
      };
    } catch {
      throw problem(
        'READ_FAILED',
        'No se pudo leer la ficha. Revisa la URL final o completa los datos manualmente.',
      );
    }
  }
  return service.tx(async (c) => {
    if (b.action === 'storeRights' || b.action === 'excludeStore') {
      await c.query('SELECT pg_advisory_xact_lock(526031)');
      const shop = await service.one('SELECT * FROM findi.external_stores WHERE id=$1 FOR UPDATE',[id(b.id)],c);
      requireFields(shop && !shop.excluded_at, 'Tienda desconocida o excluida permanentemente.');
      if (b.action === 'excludeStore') {
        const reason=text(b.reason,500);
        requireFields(reason && text(b.domain,255).toLowerCase()===shop.domain_key,'Confirma el dominio y el motivo.');
        const excluded=await c.query(
          `UPDATE findi.external_stores SET active=false,photos_enabled=false,sync_enabled=false,
           excluded_at=now(),exclusion_reason=$2
           WHERE excluded_at IS NULL AND (domain_key=$1 OR domain_key LIKE '%.' || $1) RETURNING id`,
          [shop.domain_key,reason]);
        await c.query('DELETE FROM findi.catalog_queue WHERE store_id=ANY($1::uuid[])',[excluded.rows.map(r=>r.id)]);
        await service.audit(a,'external_exclusion',shop.id,shop.domain_key,c);
      } else {
        const status=b.authorization, note=text(b.note,500);
        requireFields(['pending','authorized','rejected'].includes(status) && typeof b.photos==='boolean','Revisa la autorización.');
        requireFields(status!=='authorized'||note,'Registra una referencia del permiso obtenido.');
        const denied=status==='rejected';
        await c.query(`UPDATE findi.external_stores SET rights_status=$2,authorization_note=$3,reviewed_at=now(),
          photos_enabled=$4,active=active AND NOT $5,sync_enabled=sync_enabled AND NOT $5 WHERE id=$1`,
          [shop.id,status,note,!denied&&b.photos,denied]);
        if(denied)await c.query('DELETE FROM findi.catalog_queue WHERE store_id=$1',[shop.id]);
        await service.audit(a,'external_rights',shop.id,status+' photos='+String(!denied&&b.photos),c);
      }
      return {saved:true};
    }
    if (b.action === 'storeVisibility') {
      requireFields(typeof b.active === 'boolean', 'Selecciona la visibilidad.');
      const store = await service.one(
        "UPDATE findi.external_stores SET active=$2 WHERE id=$1 AND excluded_at IS NULL AND rights_status<>'rejected' RETURNING id,name,active",
        [id(b.id), b.active], c,
      );
      requireFields(store, 'Tienda desconocida, rechazada o excluida.');
      await service.audit(a, 'external_store_visibility', store.id, b.active ? 'visible' : 'hidden', c);
      return store;
    }
    if (b.action === 'store') {
      const name = text(b.name, 100);
      requireFields(
        name && typeof b.active === 'boolean',
        'Indica el nombre de la tienda.',
      );
      const locations = [];
      if (b.locations !== undefined) {
        requireFields(Array.isArray(b.locations) && b.locations.length <= 50, 'Revisa las ubicaciones.');
        for (const location of b.locations) {
          const commune = text(location?.commune,80);
          const city = text(location?.city,100);
          const region = await service.validateTerritory(commune, undefined, c);
          locations.push({region,commune,city});
        }
      }
      if(!b.id) {
        await c.query('SELECT pg_advisory_xact_lock(526031)');
        const domain=url(b.origin).hostname.replace(/^www[.]/,'');
        const blocked=await service.one("SELECT id FROM findi.external_stores WHERE excluded_at IS NOT NULL AND ($1=domain_key OR $1 LIKE '%.' || domain_key) LIMIT 1",[domain],c);
        requireFields(!blocked,'El dominio está en la lista de exclusión permanente.');
      }
      const store = b.id
        ? await service.one(
            'UPDATE findi.external_stores SET name=$2,locations=coalesce($4::jsonb,locations) WHERE id=$1 AND active=$3 AND excluded_at IS NULL RETURNING *',
            [id(b.id), name, b.active, b.locations === undefined ? null : JSON.stringify(locations)],
            c,
          )
        : await service.one(
            'INSERT INTO findi.external_stores(name,origin,active,locations) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING RETURNING *',
            [name, url(b.origin).origin, b.active,JSON.stringify(locations)],
            c,
          );
      requireFields(
        store,
        b.id ? 'La tienda cambió. Actualiza la página antes de guardar.' : 'El dominio ya está registrado.',
      );
      await service.audit(a, 'external_store', store.id, name, c);
      return store;
    }
    if (b.action === 'visibility') {
      requireFields(typeof b.active === 'boolean');
      const p = await service.one(
        "UPDATE findi.external_parts SET active=$2,review=null WHERE id=$1 AND store_id IN (SELECT id FROM findi.external_stores WHERE excluded_at IS NULL AND rights_status<>'rejected') RETURNING id",
        [id(b.id), b.active],
        c,
      );
      requireFields(p);
      await service.audit(a, 'external_visibility', p.id, String(b.active), c);
      return p;
    }
    requireFields(
      (b.action === 'import' ||
        (b.action === 'publish' && b.rows?.length === 1)) &&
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
    requireFields(s && !s.excluded_at && s.rights_status!=='rejected','Selecciona una tienda que admita importaciones.');
    const publishing = b.action === 'publish';
    if (publishing) requireFields(s.active, 'La tienda está pausada.');
    const seen = new Set<string>();
    const batch = [];
    const skus = new Set<string>();
    for (const [i, r] of b.rows.entries()) {
      const msg = 'Fila ' + (i + 1) + ': ';
      let link: string;
      try {
        link = productLink(r?.url, s.origin);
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
      const sku = text(r.sku, 100) || null;
      if (sku) {
        requireFields(
          !skus.has(sku.toLowerCase()),
          msg + 'SKU repetido en esta tienda.',
        );
        skus.add(sku.toLowerCase());
      }
      const raw = !s.photos_enabled ? [] :
        typeof r.imageUrl === 'string' && r.imageUrl
          ? r.imageUrl.split('|')
          : (r.imageUrls ?? []);
      requireFields(
        Array.isArray(raw) && raw.length <= 6,
        msg + 'Usa hasta seis imágenes.',
      );
      const imageUrls = [
        ...new Set(raw.map((v: unknown) => url(v, s.origin).href)),
      ];
      if (publishing)
        requireFields(
          price > 0 &&
            !/^(outofstock|soldout|discontinued)$/i.test(r.stock || '') &&
            (!s.photos_enabled || imageUrls.length) &&
            new URL(link).pathname !== '/',
          'Indica el enlace de la ficha, un precio y al menos una foto.',
        );
      batch.push({
        link,
        name,
        price: price || null,
        condition,
        sku,
        part: text(r.partNumber, 100),
        make: text(r.make, 80),
        model: text(r.model, 100),
        year: year || null,
        details: {
          description: text(r.description, 1200),
          years: catalogYears(r.years,year,name),
          partBrand: text(r.partBrand,80),
          ...(imageUrls.length ? { imageUrls } : {}),
        },
      });
    }
    const params = [s.id, JSON.stringify(batch)];
    const input = `jsonb_to_recordset($2::jsonb) AS x(link text,name text,price int,condition text,sku text,part text,make text,model text,year int,details jsonb)`;
    const conflict = await service.one(
      `SELECT x.sku FROM ${input} JOIN findi.external_parts p ON p.store_id=$1 AND lower(p.seller_sku)=lower(x.sku) WHERE p.url<>x.link LIMIT 1`,
      params,
      c,
    );
    requireFields(!conflict, 'SKU asociado a otra ficha: ' + conflict?.sku);
    const result = await c.query(
      `INSERT INTO findi.external_parts AS existing(store_id,url,name,price,condition,part_number,vehicle_make,vehicle_model,vehicle_year,details,seller_sku)
      SELECT $1,x.link,x.name,x.price,x.condition,x.part,x.make,x.model,x.year,x.details,x.sku FROM ${input}
      ON CONFLICT(url) DO ${publishing ? 'NOTHING' : 'UPDATE SET name=excluded.name,price=excluded.price,condition=excluded.condition,part_number=excluded.part_number,vehicle_make=excluded.vehicle_make,vehicle_model=excluded.vehicle_model,vehicle_year=excluded.vehicle_year,details=(CASE WHEN existing.vehicle_model=excluded.vehicle_model AND existing.vehicle_make=excluded.vehicle_make THEN existing.details ELSE existing.details-$$modelsByMake$$ END) || excluded.details,seller_sku=coalesce(excluded.seller_sku,existing.seller_sku),updated_at=now(),checked_at=null,review=null'} RETURNING id,url`,
      params,
    );
    requireFields(
      result.rows.length === batch.length,
      'Esta ficha ya existe. Puedes editarla en Tiendas externas.',
    );
    const keys = new Map(result.rows.map((row) => [row.url, row.id]));
    const ids = batch.map((row) => keys.get(row.link));
    await service.audit(a, 'external_import', s.id, String(seen.size), c);
    return { count: seen.size, ids };
  });
}
