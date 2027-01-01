import { load } from 'cheerio';
import { MAKES, normalize } from './domain.js';
import { extractProduct, readSource, syncPhotos, url } from './external.js';
import type { AutoService } from './service.js';

export function sitemapLinks(body: string, origin: string) {
  const $ = load(body, { xml: true });
  const links = (selector: string) =>
    $(selector)
      .toArray()
      .flatMap((el) => {
        try {
          return [url($(el).text().trim(), origin).href];
        } catch {
          return [];
        }
      });
  return {
    maps: links('sitemap > loc').filter((v) => /product/i.test(v)),
    products: [
      ...new Set(
        links('url > loc').filter((v) =>
          /\/(products?|producto|p)\//.test(new URL(v).pathname),
        ),
      ),
    ],
  };
}
async function discover(
  service: AutoService,
  shop: any,
  readSource: typeof import('./external.js').readSource,
) {
  const read = async (link: string) =>
    sitemapLinks(
      (await readSource(url(link, shop.origin), false, true)).data.toString(),
      shop.origin,
    );
  let { maps, products } = await read(shop.sitemap);
  if (maps.length)
    products = (await read(maps[shop.cursor_no % maps.length])).products;
  if (!products.length) throw Error('EMPTY');
  await service.pool.query(
    `INSERT INTO findi.catalog_queue(url,store_id)
 SELECT link,$1 FROM unnest($2::text[]) AS link
 WHERE NOT EXISTS(SELECT 1 FROM findi.external_parts WHERE url=link)
 AND NOT EXISTS(SELECT 1 FROM findi.catalog_queue WHERE url=link)
 LIMIT greatest(0,300-(SELECT count(*) FROM findi.catalog_queue WHERE store_id=$1))
 ON CONFLICT DO NOTHING`,
    [shop.id, products],
  );
  await service.pool.query(
    'UPDATE findi.external_stores SET scanned_at=now(),cursor_no=cursor_no+1 WHERE id=$1',
    [shop.id],
  );
}
export function issue(p: any, item: ReturnType<typeof extractProduct>) {
  if (!item.name || !item.price || item.price > 2000000000)
    return 'Precio o nombre sin confirmar';
  if (p?.part_number && item.partNumber && p.part_number !== item.partNumber)
    return 'Referencia distinta';
  if (p?.price && Math.abs(item.price - p.price) > p.price * 0.3)
    return 'Variación superior al 30 %';
  return null;
}
export async function syncCatalog(
  service: AutoService,
  fetchSource = readSource,
) {
  const started = Date.now();
  // Serialize claims only. Never hold a database transaction across HTTP calls.
  const run = await service.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(735028)');
    const usage = await service.one(
      `SELECT coalesce(sum(attempts),0)::int attempts,
 coalesce(sum(coalesce(duration_ms,120000)),0)::int elapsed,
 bool_or(duration_ms IS NULL AND started>now()-interval '4 minutes') busy
 FROM findi.catalog_runs WHERE started>=now()-interval '24 hours'`,
      [],
      c,
    );
    if (usage.busy || usage.elapsed >= 1080000) return;
    if (
      !(await service.one(
        'SELECT 1 FROM findi.external_stores WHERE active AND sync_enabled LIMIT 1',
        [],
        c,
      ))
    )
      return;
    const row = await service.one(
      'INSERT INTO findi.catalog_runs DEFAULT VALUES RETURNING id',
      [],
      c,
    );
    return { id: row.id, left: Math.max(0, 100 - usage.attempts) };
  });
  if (!run) return;
  const stats = {
    maps: 0,
    checked: 0,
    changed: 0,
    pending: 0,
    errors: 0,
    photos: 0,
    review: 0,
  };
  const query = service.pool.query.bind(service.pool);
  const enabled =
    's.active AND s.sync_enabled AND (s.retry_after IS NULL OR s.retry_after<now())';
  const cooldown = async (id: string, e: any) => {
    stats.errors++;
    await query(
      'UPDATE findi.external_stores SET retry_after=now()+$2::interval WHERE id=$1',
      [id, [403, 429].includes(e.status) ? '24 hours' : '1 hour'],
    );
  };
  try {
    await query(
      "DELETE FROM findi.catalog_runs WHERE started<now()-interval '30 days'",
    );
    await query(
      "DELETE FROM findi.catalog_queue WHERE (attempts>=3 AND due<now()-interval '30 days') OR EXISTS(SELECT 1 FROM findi.external_parts p WHERE p.url=catalog_queue.url)",
    );
    const shop = await service.one(
      `SELECT * FROM findi.external_stores s WHERE ${enabled} AND sitemap IS NOT NULL AND (scanned_at IS NULL OR scanned_at<now()-interval '24 hours') ORDER BY scanned_at NULLS FIRST,id LIMIT 1`,
    );
    if (shop)
      try {
        await discover(service, shop, fetchSource);
        stats.maps++;
      } catch (e) {
        await cooldown(shop.id, e);
      }
    const space = await service.one(
      `SELECT greatest(0,1000-count(*))::int AS slots,pg_total_relation_size('findi.external_photos')<150000000 AS ok FROM findi.external_parts`,
    );
    const jobs = (
      await query(`SELECT p.*,s.origin FROM findi.external_parts p JOIN findi.external_stores s ON s.id=p.store_id
 LEFT JOIN (SELECT resource,count(*) hits FROM findi.auto_events WHERE name='view' AND created_at>now()-interval '7 days' GROUP BY resource) v ON v.resource=p.id::text
 WHERE ${enabled} AND p.active AND (p.attempted_at IS NULL OR p.attempted_at<now()-interval '6 hours')
 AND (p.checked_at IS NULL OR p.checked_at<now()-CASE WHEN hits>=5 THEN interval '12 hours' WHEN hits>0 THEN interval '3 days' ELSE interval '7 days' END)
 ORDER BY p.attempted_at NULLS FIRST,p.id LIMIT 6`)
    ).rows;
    if (space.ok && run.left)
      jobs.push(
        ...(
          await query(
            `SELECT * FROM (SELECT DISTINCT ON (q.store_id) q.url,q.store_id,s.origin FROM findi.catalog_queue q JOIN findi.external_stores s ON s.id=q.store_id
 WHERE ${enabled} AND q.due<=now() AND q.attempts<3 AND NOT EXISTS(SELECT 1 FROM findi.external_parts p WHERE p.url=q.url)
 ORDER BY q.store_id,q.due,q.url) candidates ORDER BY random() LIMIT $1`,
            [Math.min(3, run.left, space.slots)],
          )
        ).rows,
      );
    const blocked = new Set<string>();
    for (const p of jobs) {
      if (Date.now() - started > 55000) break;
      if (blocked.has(p.store_id)) continue;
      if (p.id)
        await query(
          'UPDATE findi.external_parts SET attempted_at=now() WHERE id=$1',
          [p.id],
        );
      else {
        await query(
          'UPDATE findi.catalog_runs SET attempts=attempts+1 WHERE id=$1',
          [run.id],
        );
        await query(
          "UPDATE findi.catalog_queue SET attempts=attempts+1,due=now()+interval '7 days' WHERE url=$1",
          [p.url],
        );
      }
      try {
        const u = url(p.url, p.origin);
        const item = extractProduct((await fetchSource(u)).data.toString(), u);
        stats.checked++;
        const reason = issue(p, item);
        const out = ['OutOfStock', 'Discontinued', 'SoldOut'].includes(
          item.stock ?? '',
        );
        if (p.id) {
          if (reason) {
            await query(
              'UPDATE findi.external_parts SET review=$2 WHERE id=$1',
              [p.id, reason],
            );
            stats.review++;
            continue;
          }
          const saved = await service.tx(async (c) => {
            const updated = await service.one(
              `UPDATE findi.external_parts SET price=$2,checked_at=now(),review=null,
 sold_out=CASE WHEN $3 THEN true WHEN $4 THEN false ELSE sold_out END
 WHERE id=$1 AND date_trunc('milliseconds',updated_at)=$5 AND active RETURNING id`,
              [p.id, item.price, out, item.stock === 'InStock', p.updated_at],
              c,
            );
            if (updated && p.price !== item.price) {
              await c.query(
                'INSERT INTO findi.catalog_prices(part_id,old_price,new_price) VALUES($1,$2,$3)',
                [p.id, p.price, item.price],
              );
              stats.changed++;
            }
            return updated;
          });
          if (saved && space.ok && item.images.length && !out)
            await syncPhotos(service, null, p.id, item.images);
        } else {
          if (reason || out || !item.images.length) {
            stats.review++;
            continue;
          }
          const make =
            MAKES.find((m) =>
              (' ' + normalize(item.name) + ' ').includes(
                ' ' + normalize(m) + ' ',
              ),
            ) ?? '';
          const row = await service.one(
            `INSERT INTO findi.external_parts(store_id,url,name,price,condition,part_number,vehicle_make,vehicle_model,details,active,review,checked_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,'','{}',false,'Revisar antes de publicar',now()) ON CONFLICT DO NOTHING RETURNING id`,
            [
              p.store_id,
              p.url,
              item.name,
              item.price,
              item.condition,
              item.partNumber,
              make,
            ],
          );
          if (row) {
            const photos = await syncPhotos(service, null, row.id, item.images);
            stats.photos += photos.count;
            stats.pending++;
          }
          await query('DELETE FROM findi.catalog_queue WHERE url=$1', [p.url]);
        }
      } catch (e) {
        blocked.add(p.store_id);
        await cooldown(p.store_id, e);
        if (p.id)
          await query(
            "UPDATE findi.external_parts SET review='No se pudo consultar la ficha' WHERE id=$1",
            [p.id],
          );
      }
    }
  } finally {
    await query(
      'UPDATE findi.catalog_runs SET duration_ms=$2,report=$3 WHERE id=$1',
      [run.id, Date.now() - started, stats],
    );
  }
  return stats;
}
