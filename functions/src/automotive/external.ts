import {fillProduct} from './product-fields.js';
import {storeRules,checkRules,eligible,normalizePartName,referenceMedia} from './index-policy.js';
import {createHash} from 'node:crypto';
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
            type: (res.headers['content-type']||'').split(';')[0].trim(),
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
  const attributes=new Map<string,string>();
  const field=(label:unknown,value:unknown)=>{
    if(typeof label!=='string'||!['string','number'].includes(typeof value))return;
    const k=label.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[: ]+$/,'').trim();
    if(!attributes.has(k)) attributes.set(k,text(String(value),100));
  };
  for(const v of [product?.additionalProperty].flat()) field(v?.name,v?.value);
  $('table tr').each((_,row)=>{
    const cells=$(row).children('th,td');
    if(cells.length===2)field(cells.eq(0).text(),cells.eq(1).text());
  });
  const attr=(...labels:string[])=>labels.map(k=>attributes.get(k)).find(Boolean)||'';
  const offer = [product?.offers].flat()[0];
  const currency = offer?.priceCurrency ?? meta('product:price:currency');
  const rawPrice=offer?.price ?? meta('product:price:amount') ?? $('[itemprop=price]').first().attr('content');
  const price = Number(rawPrice);
  const display=$('.summary .price ins .amount,.summary .price .amount,.product-price,[itemprop=price]').first().text().trim();
  const clp=display.match(/^(?:CLP\s*)?\$\s*(\d{1,3}(?:\.\d{3})+|\d+)$/i);
  const localPrice=clp && base?.hostname.endsWith('.cl') && !currency && rawPrice==null ? Number(clp[1].replaceAll('.','')) : null;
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
      (currency || $('[itemprop=priceCurrency]').first().attr('content')) === 'CLP' && Number.isInteger(price) && price > 0 ? price : localPrice,
    partBrand:text(product?.brand?.name || (typeof product?.brand==='string'?product.brand:'') || attr('marca del repuesto','marca repuesto','fabricante'),80),
    make:attr('marca vehiculo','marca del vehiculo','marca de auto'),
    model:attr('modelo vehiculo','modelo del vehiculo','modelo de auto'),
    years:attr('anos','ano','rango de anos','ano vehiculo'),
    sku: text(String(product?.sku || attr('sku','codigo tienda') || $('.sku').first().text()), 100),
    partNumber: text(String(attr('oem','codigo oem','numero oem','referencia oem') || product?.mpn || ''), 100),
    condition: /(?:^|\/)NewCondition$/i.test(String(offer?.itemCondition ?? product?.itemCondition))
      ? 'nuevo'
      : 'sin_informar',
  };
}

export const externalFrom = ` FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id WHERE s.active AND ${eligible}`;
export function externalPart(p: any) {
  return {
    sourceType: 'external',
    externalUrl: p.url,
    id: p.id,
    name: normalizePartName(p.name),
    price: p.expired ? null : p.price,
    priceStatus: p.expired ? 'expired' : p.aging ? 'aging' : 'recent',
    condition: p.condition,
    partNumber: p.part_number,
    details: { partBrand: p.details.partBrand },
    media: referenceMedia(normalizePartName(p.name)),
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

async function readRules(origin:string){
  try {
    const response=await readSource(url(origin+'/robots.txt'),false,true);
    const rules=response.data.toString();
    requireFields(response.type==='text/plain' && rules.length<=128000 && !/<html/i.test(rules));
    return rules;
  } catch(e:any){
    if(e.status===404)return '';
    throw problem('RULES_UNAVAILABLE','No se pudo comprobar robots.txt. La lectura queda bloqueada.');
  }
}

export async function external(service: AutoService, a: Actor, b: any, rulesFor=readRules, source=readSource): Promise<any> {
  if (!a.admin)
    problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
  if(b.action==='resolveUrl'){
    const u=url(b.url);
    requireFields(u.pathname!=='/','Ingresa el enlace completo de un producto.');
    const domain=u.hostname.replace(/^www[.]/,'');
    return service.tx(async c=>{
      await c.query('SELECT pg_advisory_xact_lock(526031)');
      const excluded=await service.one("SELECT 1 FROM findi.external_stores WHERE excluded_at IS NOT NULL AND ($1=domain_key OR $1 LIKE '%.'||domain_key)",[domain],c);
      requireFields(!excluded,'El dominio está excluido.');
      let shop=await service.one('SELECT id,origin,rights_status FROM findi.external_stores WHERE domain_key=$1',[domain],c);
      const created=!shop;
      if(!shop){
        shop=await service.one('INSERT INTO findi.external_stores(name,origin,active) VALUES($1,$2,false) RETURNING id,origin,rights_status',[domain,u.origin],c);
        await service.audit(a,'external_store',shop.id,domain,c);
      }
      requireFields(shop.rights_status!=='rejected','La tienda está restringida.');
      u.host=new URL(shop.origin).host;
      const link=productLink(u.href,shop.origin);
      const existing=await service.one('SELECT * FROM findi.external_parts WHERE url=$1 AND store_id=$2',[link,shop.id],c);
      return {storeId:shop.id,created,url:link,existing};
    });
  }
  if (b.action === 'runs')
    return (
      await service.pool.query(
        'SELECT * FROM findi.catalog_runs ORDER BY started DESC LIMIT 6',
      )
    ).rows;
  if (b.action === 'sync') throw problem('MANUAL_ONLY','Solo se permiten cargas manuales.');
  if(b.action==='storePage'){
    const stats=await service.one(`SELECT count(*)::int total,count(*) FILTER(WHERE excluded_at IS NOT NULL)::int blocked
      FROM findi.external_stores`);
    const picker=b.picker===true;
    const excluded=b.excluded===true;
    const count=picker?stats.total:excluded?stats.blocked:stats.total-stats.blocked;
    const page=Math.max(0,Math.min(parseInt(b.page)||0,Math.ceil(count/20)-1));
    const selected=picker && b.id?id(b.id):null;
    const shops=(await service.pool.query(`WITH page AS (
      SELECT id FROM findi.external_stores WHERE $1 OR (excluded_at IS NOT NULL)=$2
      ORDER BY name,id LIMIT 20 OFFSET $3)
      SELECT s.*, (SELECT count(*)::int FROM findi.external_parts p WHERE p.store_id=s.id) total,
        CASE WHEN NOT $1 THEN (SELECT count(*)::int FROM findi.external_parts p WHERE p.store_id=s.id AND ${eligible}) END eligible,
        CASE WHEN NOT $1 THEN (SELECT jsonb_agg(r ORDER BY r.reviewed_at DESC) FROM
          (SELECT * FROM findi.index_reviews WHERE store_id=s.id ORDER BY reviewed_at DESC LIMIT 20) r) END reviews
      FROM findi.external_stores s WHERE s.id IN (SELECT id FROM page) OR s.id=$4 ORDER BY s.name,s.id`,
      [picker,excluded,page*20,selected])).rows.map(({robots_rules,...shop})=>shop);
    const visible=picker?0:(await service.one('SELECT count(*)::int n '+externalFrom)).n;
    return {...stats,shops,visible,page,count};
  }
  if (b.action === 'list')
    return (
      await service.pool.query(
        `SELECT s.*,(SELECT jsonb_agg(r ORDER BY r.reviewed_at DESC) FROM (SELECT * FROM findi.index_reviews WHERE store_id=s.id ORDER BY reviewed_at DESC LIMIT 20) r) reviews,count(p.id)::int total,count(p.id) FILTER (WHERE ${eligible})::int eligible FROM findi.external_stores s LEFT JOIN findi.external_parts p ON p.store_id=s.id GROUP BY s.id ORDER BY s.name`,
      )
    ).rows.map(({robots_rules,...shop})=>shop);
  if (b.action === 'inventoryPage') {
    const size=Math.min(100,Math.max(1,parseInt(b.size)||20));
    const args=[b.storeId?id(b.storeId):null,text(b.search,100)];
    const from=`FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id
      WHERE ($1::uuid IS NULL OR p.store_id=$1)
      AND ($2='' OR strpos(lower(concat_ws(' ',p.name,p.seller_sku,p.part_number,s.name)),lower($2))>0)`;
    const {total}=await service.one('SELECT count(*)::int total '+from,args);
    const offset=Math.min(Math.max(0,parseInt(b.offset)||0),Math.max(0,Math.ceil(total/size)-1)*size);
    const rows=(await service.pool.query(`SELECT p.*,s.name shop,(s.excluded_at IS NULL AND s.rights_status='authorized') editable ${from}
      ORDER BY p.updated_at DESC,p.id LIMIT $3 OFFSET $4`,[...args,size,offset])).rows;
    return {rows,total,offset};
  }
  if (b.action === 'reviewProduct') {
    const p=await service.one(`SELECT id,store_id,url,seller_sku,updated_at::text modified,checked_at::text checked
      FROM findi.external_parts WHERE id=$1`,[id(b.id)]);
    requireFields(p,'Producto no encontrado.');
    const item=await external(service,a,{action:'preview',storeId:p.store_id,url:p.url},rulesFor,source);
    requireFields(!p.seller_sku || !item.sku || p.seller_sku.toLowerCase()===item.sku.toLowerCase(),'El SKU cambió. Comprueba la ficha original.');
    requireFields(Number.isSafeInteger(item.price) && item.price>0 && item.price<=2147483647,'No se encontró un precio válido en CLP.');
    const stock=/^(outofstock|soldout|discontinued)$/i.test(item.stock)?true:/^instock$/i.test(item.stock)?false:null;
    const row=await service.one(`UPDATE findi.external_parts p SET price=$2,sold_out=coalesce($3,p.sold_out),checked_at=now(),review=NULL
      FROM findi.external_stores s WHERE p.id=$1 AND p.store_id=s.id AND s.id=$4 AND p.url=$5
      AND s.rights_status='authorized' AND s.excluded_at IS NULL AND p.updated_at=$6::timestamptz
      AND p.checked_at IS NOT DISTINCT FROM $7::timestamptz
      RETURNING p.price,p.sold_out,p.checked_at,p.review`,[p.id,item.price,stock,p.store_id,p.url,p.modified,p.checked]);
    requireFields(row,'La ficha cambió. Recarga los productos.');
    return {...row,stockVerified:stock!==null};
  }
  if (b.action === 'inventory')
    return (
      await service.pool.query(
        `SELECT p.*,s.name shop FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id
          WHERE ($1::uuid IS NULL OR p.store_id=$1) AND ($3='' OR strpos(lower(concat_ws(' ',p.name,p.seller_sku,p.part_number,s.name)),lower($3))>0)
          ORDER BY p.updated_at DESC,p.id LIMIT 51 OFFSET $2`,
        [b.storeId?id(b.storeId):null, Math.max(0, parseInt(b.offset) || 0),text(b.search,100)],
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
    const s=await service.one("SELECT * FROM findi.external_stores WHERE id=$1 AND excluded_at IS NULL AND rights_status='authorized'",[id(b.storeId)]);
    requireFields(s,'Revisa las condiciones de la tienda antes de leer fichas.');
    const u=url(productLink(b.url,s.origin),s.origin);
    requireFields(Date.now()-Date.parse(s.reviewed_at)<86400000,'Actualiza la revisión de robots.txt antes de consultar esta tienda.');
    const delay=checkRules(s.origin,s.robots_rules,u.href);
    const reserved=await service.one(`UPDATE findi.external_stores SET next_read_at=now()+$2*interval '1 second'
      WHERE id=$1 AND rights_status='authorized' AND excluded_at IS NULL AND (next_read_at IS NULL OR next_read_at<=now())
      RETURNING id`,[s.id,delay]);
    requireFields(reserved,'Espera antes de volver a consultar esta tienda.');
    try {
      const html=(await source(u)).data.toString();
      if(/<title[^>]*>[^<]*(captcha|access denied|just a moment|acceso denegado)/i.test(html))
        throw Object.assign(Error(),{status:403});
      const product = extractProduct(html, u);
      return {
        ...fillProduct(product,await service.vehicleOptions()),
        url: u.href,
      };
    } catch (error:any) {
      if([401,403,429].includes(error.status)){
        await service.tx(async c=>{
          const reason='Acceso restringido por la fuente · '+error.status;
          await c.query(`WITH blocked AS (
            UPDATE findi.external_stores SET active=false,sync_enabled=false,rights_status='rejected',authorization_note=$2,reviewed_at=now()
            WHERE id=$1 AND excluded_at IS NULL RETURNING id,terms_url)
            INSERT INTO findi.index_reviews(store_id,decision,terms_url,note,reviewer)
            SELECT id,'rejected',terms_url,$2,$3 FROM blocked`,[s.id,reason,a.uid]);
          await service.audit(a,'index_read_blocked',s.id,String(error.status),c);
        });
        throw problem('ACCESS_RESTRICTED','La fuente restringió el acceso. Tienda oculta hasta nueva revisión.');
      }
      throw problem(
        'READ_FAILED',
        'No se pudo leer la ficha. Revisa la URL final y las restricciones del sitio.',
      );
    }
  }
  let termsUrl:string|null=null, rules:string|null=null;
  if(b.action==='storeRights' && b.authorization==='authorized' && b.photos===false){
    const shop=await service.one('SELECT origin FROM findi.external_stores WHERE id=$1 AND excluded_at IS NULL',[id(b.id)]);
    requireFields(shop && b.reviewConfirmed===true && text(b.note,500),'Confirma la revisión y registra sus fundamentos.');
    termsUrl=url(b.termsUrl,shop.origin).href;
    const slot=await service.one("UPDATE findi.external_stores SET next_read_at=now()+interval '5 seconds' WHERE id=$1 AND excluded_at IS NULL AND (next_read_at IS NULL OR next_read_at<=now()) RETURNING id",[b.id]);
    requireFields(slot,'Espera antes de repetir la revisión de esta tienda.');
    rules=await rulesFor(shop.origin);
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
        requireFields(['pending','authorized','rejected'].includes(status) && b.photos===false,'Revisa la autorización.');
        requireFields(status!=='authorized'||note,'Registra una referencia del permiso obtenido.');
        const denied=status!=='authorized';
        await c.query(`UPDATE findi.external_stores SET rights_status=$2,authorization_note=$3,reviewed_at=now(),
          terms_url=$4,robots_rules=$6,active=active AND NOT $5,sync_enabled=false WHERE id=$1`,
          [shop.id,status,note,termsUrl,denied,rules]);
        if(denied)await c.query('DELETE FROM findi.catalog_queue WHERE store_id=$1',[shop.id]);
        await service.audit(a,'external_rights',shop.id,status+' photos=false',c);
      }
      await c.query('INSERT INTO findi.index_reviews(store_id,reviewer,decision,terms_url,note,robots_hash) VALUES($1,$2,$3,$4,$5,$6)',
        [shop.id,a.uid,b.action==='excludeStore'?'excluded':b.authorization,termsUrl,text(b.reason||b.note,500),rules===null?null:createHash('sha256').update(rules).digest('hex')]);
      return {saved:true};
    }
    if (b.action === 'storeVisibility') {
      requireFields(typeof b.active === 'boolean', 'Selecciona la visibilidad.');
      const store = await service.one(
        "UPDATE findi.external_stores SET active=$2 WHERE id=$1 AND excluded_at IS NULL AND (NOT $2 OR rights_status='authorized') RETURNING id,name,active",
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
            [name, url(b.origin).origin, false,JSON.stringify(locations)],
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
        (['publish','updateProduct','createProduct'].includes(b.action) && b.rows?.length === 1)) &&
        Array.isArray(b.rows) &&
        b.rows.length > 0 &&
        b.rows.length <= 1000,
      'Importa entre 1 y 1.000 fichas.',
    );
    const s = await service.one(
      'SELECT * FROM findi.external_stores WHERE id=$1 FOR SHARE',
      [id(b.storeId)],
      c,
    );
    requireFields(s && !s.excluded_at && s.rights_status==='authorized','Primero registra una revisión favorable de la tienda.');
    requireFields(Date.now()-Date.parse(s.reviewed_at)<86400000,'Actualiza la revisión de robots.txt antes de importar.');
    const publishing = b.action === 'publish';
    if (publishing) requireFields(s.active, 'La tienda está pausada.');
    const seen = new Set<string>();
    const batch = [];
    const checkLink = storeRules(s.origin,s.robots_rules);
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
      checkLink(link);
      requireFields(!seen.has(link), msg + 'URL repetida.');
      seen.add(link);
      const name = normalizePartName(text(r.name, 160)),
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
      requireFields(!/^(outofstock|soldout|discontinued)$/i.test(r.stock || ''),msg+'Producto agotado o discontinuado.');
      if (publishing)
        requireFields(
          price > 0 &&
            !/^(outofstock|soldout|discontinued)$/i.test(r.stock || '') &&
            (!s.photos_enabled || imageUrls.length) &&
            new URL(link).pathname !== '/',
          'Indica el enlace de una ficha disponible y su precio.',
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
          years: catalogYears(r.years,year,name),
          partBrand: text(r.partBrand,80),
          ...(imageUrls.length ? { imageUrls } : {}),
        },
      });
    }
    if(b.action==='updateProduct'){
      const existing=await service.one('SELECT id FROM findi.external_parts WHERE id=$1 AND store_id=$2 AND url=$3 FOR UPDATE',[id(b.id),s.id,batch[0].link],c);
      requireFields(existing,'La ficha cambió. Vuelve a seleccionarla.');
    }
    const params = [s.id, JSON.stringify(batch)];
    const input = `jsonb_to_recordset($2::jsonb) AS x(link text,name text,price int,condition text,sku text,part text,make text,model text,year int,details jsonb)`;
    if (skus.size) {
      const conflict = await service.one(
        `SELECT x.sku FROM ${input} JOIN findi.external_parts p ON p.store_id=$1 AND lower(p.seller_sku)=lower(x.sku) WHERE p.url<>x.link LIMIT 1`,
        params, c,
      );
      requireFields(!conflict, 'SKU asociado a otra ficha: ' + conflict?.sku);
    }
    const createOnly = publishing || b.action==='createProduct';
    // Keep the original identifiers on retries. Refresh unchanged listings at most once per Chilean day.
    const update = `UPDATE SET name=excluded.name,price=excluded.price,condition=excluded.condition,
      part_number=excluded.part_number,vehicle_make=excluded.vehicle_make,
      vehicle_model=excluded.vehicle_model,vehicle_year=excluded.vehicle_year,
      details=(CASE WHEN existing.vehicle_model=excluded.vehicle_model AND existing.vehicle_make=excluded.vehicle_make
        THEN existing.details ELSE existing.details-'modelsByMake' END) || excluded.details,
      seller_sku=coalesce(excluded.seller_sku,existing.seller_sku),updated_at=now(),checked_at=null,review=null
      WHERE existing.store_id=excluded.store_id AND (
        (existing.name,existing.price,existing.condition,existing.part_number,existing.vehicle_make,existing.vehicle_model,existing.vehicle_year)
          IS DISTINCT FROM
        (excluded.name,excluded.price,excluded.condition,excluded.part_number,excluded.vehicle_make,excluded.vehicle_model,excluded.vehicle_year)
        OR (excluded.seller_sku IS NOT NULL AND existing.seller_sku IS DISTINCT FROM excluded.seller_sku)
        OR existing.details IS DISTINCT FROM (existing.details || excluded.details)
        OR existing.review IS NOT NULL
        OR (coalesce(existing.checked_at,existing.updated_at) AT TIME ZONE 'America/Santiago')::date
            < (now() AT TIME ZONE 'America/Santiago')::date)`;
    const result = await c.query(
      `INSERT INTO findi.external_parts AS existing(store_id,url,name,price,condition,part_number,vehicle_make,vehicle_model,vehicle_year,details,seller_sku)
      SELECT $1,x.link,x.name,x.price,x.condition,x.part,x.make,x.model,x.year,x.details,x.sku FROM ${input}
      ON CONFLICT(url) DO ${createOnly ? 'NOTHING' : update} RETURNING id,url`,
      params,
    );
    const keys = new Map(result.rows.map((row) => [row.url, row.id]));
    if (!createOnly && keys.size < batch.length) {
      const unchanged = batch.filter(row=>!keys.has(row.link)).map(row=>row.link);
      const prior = await c.query('SELECT url,id FROM findi.external_parts WHERE store_id=$1 AND url=ANY($2::text[])',[s.id,unchanged]);
      for (const row of prior.rows) keys.set(row.url,row.id);
    }
    requireFields(keys.size===batch.length,'Esta ficha ya existe. Puedes editarla en Tiendas indexadas.');
    const ids = batch.map((row) => keys.get(row.link));
    const written = result.rows.length;
    if (written) await service.audit(a,'external_import',s.id,String(written),c);
    return { count: seen.size, written, unchanged: batch.length-written, ids };
  });
}
