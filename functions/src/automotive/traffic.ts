import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import { isIP } from 'node:net';
import { requireFields, problem } from './domain.js';
import type { AutoService } from './service.js';

const pages = [
  'inicio',
  'buscar',
  'repuestos',
  'piezas',
  'autos',
  'negocios',
  'negocio',
  'registro',
  'publicar-mi-negocio',
  'ayuda',
  'privacidad',
  'contacto',
  'terminos-condiciones',
  'propiedad-intelectual',
];
const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function periods(now = new Date()) {
  const day = calendar.format(now);
  const monday = new Date(day + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return {
    day,
    week: monday.toISOString().slice(0, 10),
    month: day.slice(0, 8) + '01',
  };
}

// Hosting may add a CDN hop to req.ip. Forwarded values are estimates only,
// never used for authentication, billing or rate limiting.
export function visitorAddress(req: Request) {
  const addresses = [
    req.get('fastly-client-ip'),
    req.get('x-forwarded-for')?.split(',', 1)[0],
    req.ip,
  ];
  return (
    addresses
      .map((value) => value?.trim() || '')
      .find((value) => !value.includes('%') && isIP(value)) || ''
  );
}

export async function recordTraffic(
  service: AutoService,
  body: any,
  ip: string,
  agent: string,
  key: string | undefined,
) {
  requireFields(body?.consent === 'visits-v1' && pages.includes(body.page));
  const part = body.part ?? '';
  requireFields(
    typeof part === 'string' &&
      (body.page === 'piezas'
        ? /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(part)
        : part === ''),
  );
  if (
    !agent ||
    /bot|spider|crawler|slurp|headless|preview|lighthouse|curl|wget|python|facebookexternalhit|monitor|scrapy/i.test(
      agent,
    ) ||
    !isIP(ip)
  )
    return { recorded: false };
  if (!key || key.length < 32)
    problem('TRAFFIC_DISABLED', 'Analítica no disponible.', 503);
  const { day, week, month } = periods();
  const address =
    isIP(ip) === 6 ? new URL('http://[' + ip + ']/').hostname : ip;
  const digest = (period: string, start: string) =>
    createHmac('sha256', key!)
      .update(period + '|' + start + '|' + address)
      .digest('hex');
  // One atomic statement. Only a new daily token increments the daily visitor count.
  const result = await service.pool.query(
    `
    WITH accepted AS (
      SELECT 1 WHERE $4::text='' OR EXISTS (
        SELECT FROM findi.auto_parts WHERE id=nullif($4,'')::uuid AND state='publicado' AND NOT globally_blocked)
    ), fresh AS (
      INSERT INTO findi.auto_traffic_unique(period,starts,token)
      SELECT kind,starts,token FROM (VALUES
        ('day',$1::date,$5::text),('week',$2::date,$6::text),('month',$3::date,$7::text)
      ) AS v(kind,starts,token) CROSS JOIN accepted
      ON CONFLICT DO NOTHING RETURNING period
    ), daily AS (
      INSERT INTO findi.auto_traffic_daily AS d(day,views,visitors)
      SELECT $1::date,1,(SELECT count(*) FROM fresh WHERE period='day') FROM accepted
      ON CONFLICT(day) DO UPDATE SET views=d.views+1,visitors=d.visitors+excluded.visitors
    )
    INSERT INTO findi.auto_traffic_pages AS p(day,page,part,views)
    SELECT $1::date,$8,lower($4),1 FROM accepted
    ON CONFLICT(day,page,part) DO UPDATE SET views=p.views+1`,
    [
      day,
      week,
      month,
      part,
      digest('day', day),
      digest('week', week),
      digest('month', month),
      body.page,
    ],
  );
  return { recorded: !!result.rowCount };
}

export async function trafficReport(service: AutoService) {
  const { day, week, month } = periods();
  const params = [day, week, month];
  const [series, totals, pages, parts] = await Promise.all([
    service.pool.query(
      `SELECT ($1::date-i)::text AS day,coalesce(views,0)::float8 views,coalesce(visitors,0)::float8 visitors
      FROM generate_series(0,29) i LEFT JOIN findi.auto_traffic_daily d ON d.day=$1::date-i ORDER BY i DESC`,
      [day],
    ),
    service.pool.query(
      `SELECT kind,starts::text,
       (SELECT coalesce(sum(views),0)::float8 FROM findi.auto_traffic_daily WHERE day BETWEEN starts AND $1::date) views,
       (SELECT count(*)::float8 FROM findi.auto_traffic_unique u WHERE u.period=kind AND u.starts=v.starts) visitors
      FROM (VALUES ('day',$1::date),('week',$2::date),('month',$3::date)) v(kind,starts)`,
      params,
    ),
    service.pool.query(
      `SELECT page,sum(views)::float8 views FROM findi.auto_traffic_pages WHERE day BETWEEN $1::date-29 AND $1::date GROUP BY page ORDER BY views DESC,page LIMIT 10`,
      [day],
    ),
    service.pool.query(
      `SELECT p.id,p.name,s.business_name AS store,sum(v.views)::float8 views FROM findi.auto_traffic_pages v
      JOIN findi.auto_parts p ON p.id=nullif(v.part,'')::uuid JOIN findi.stores s ON s.id=p.store_id
      WHERE v.day BETWEEN $1::date-29 AND $1::date AND v.page='piezas'
      GROUP BY p.id,p.name,s.business_name ORDER BY views DESC,p.id LIMIT 10`,
      [day],
    ),
  ]);
  return {
    series: series.rows,
    totals: totals.rows,
    pages: pages.rows,
    parts: parts.rows,
  };
}

export async function pruneTraffic(service: AutoService) {
  const { day, week, month } = periods();
  await service.pool.query(
    `WITH old_days AS (DELETE FROM findi.auto_traffic_daily WHERE day<$1::date-89),
    old_pages AS (DELETE FROM findi.auto_traffic_pages WHERE day<$1::date-89)
    DELETE FROM findi.auto_traffic_unique WHERE starts < CASE period WHEN 'day' THEN $1::date WHEN 'week' THEN $2::date ELSE $3::date END`,
    [day, week, month],
  );
}
