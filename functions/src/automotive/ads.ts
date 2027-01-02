import { randomUUID } from 'node:crypto';
import { id, normalize, problem, requireFields, text } from './domain.js';
import type { Actor, AutoService } from './service.js';
import { imageStorageConfig, uploadProductImage } from '../services/image-storage.service.js';

const today = "(now() AT TIME ZONE 'America/Santiago')::date";
const active = `enabled AND ${today} BETWEEN starts AND ends`;
const house = ['house-ads', 'house-business', 'house-parts'];
const config = async (s: AutoService) => (await s.one('SELECT config FROM findi.ad_settings')).config;
const validNumber = (n: any, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
function destination(d: any) {
  if (d.target === 'whatsapp') {
    const number = d.phone.replace(/[+ ()-]/g, '');
    requireFields(/^[1-9]\d{7,14}$/.test(number), 'Indica el número con código de país.');
    return 'https://wa.me/' + number + '?text=' + encodeURIComponent(d.message);
  }
  let u: URL;
  try {
    u = new URL(d.url);
  } catch {
    return problem('URL', 'Ingresa el enlace completo con https://');
  }
  requireFields(u.protocol === 'https:' && !u.username && !u.password, 'Usa un enlace HTTPS válido.');
  return u.href;
}

export async function bannerImage(a: Actor, kind: string, body: Buffer, type: string) {
  if (!a.admin) return problem('ADMIN_REQUIRED', 'Solo administración.', 403);
  requireFields(
    ['mobile', 'desktop'].includes(kind) && Buffer.isBuffer(body) && body.length <= 5242880,
    'Usa una imagen de hasta 5 MB.',
  );
  const { default: sharp } = await import('sharp');
  const meta = await sharp(body, { limitInputPixels: 16000000 })
    .metadata()
    .catch(() => null);
  const ratio = kind === 'mobile' ? 3 : 6;
  requireFields(
    meta?.width && meta.height && Math.abs(meta.width / meta.height - ratio) < 0.04,
    'La proporción debe ser ' + ratio + ':1.',
  );
  const file = await uploadProductImage(body, type, 'ads/' + kind);
  return { url: file.storageImageUrl };
}

export async function adAdmin(s: AutoService, a: Actor, b: any) {
  if (!a.admin) return problem('ADMIN_REQUIRED', 'Solo administración.', 403);
  if (b.action === 'images') return privateImages(s, b);
  if (b.action === 'stores') {
    return (
      await s.pool.query(
        "SELECT id,business_name FROM findi.stores WHERE auto_status='activo' AND strpos(lower(business_name),lower($1))>0 ORDER BY business_name,id LIMIT 15 OFFSET $2",
        [text(b.search, 100), Math.max(0, parseInt(b.page) || 0) * 15],
      )
    ).rows;
  }
  if (b.action === 'settings') {
    const { price, discount } = b;
    requireFields(validNumber(price, 100, 100000000) && validNumber(discount, 0, 99));
    const { commercial, house, reserve, slots, seconds, link, targeted } = b;
    requireFields(
      [commercial, house, link, targeted].every((x) => typeof x === 'boolean') &&
        validNumber(reserve, 1, 100) &&
        validNumber(slots, 2, 5) &&
        validNumber(seconds, 4, 60),
      'Revisa los porcentajes, espacios y segundos.',
    );
    return s.tx(async (c) => {
      await c.query('UPDATE findi.ad_settings SET config=$1', [
        { price, discount, commercial, house, reserve, slots, seconds, link, targeted },
      ]);
      await s.audit(a, 'ads_settings', 'home', '', c);
      return { ok: true };
    });
  }
  if (b.action === 'list') {
    const page = Math.max(0, Math.min(parseInt(b.page) || 0, 100000));
    const stats = await s.one(`SELECT count(*) FILTER(WHERE ${active})::int live,
      count(*) FILTER(WHERE data->>'payment'='pending' AND stage<>'draft')::int pending,
      coalesce(sum((data->>'amount')::bigint) FILTER(WHERE data->>'payment'='pending' AND stage='review'),0)::text unpaid,
      count(*) FILTER(WHERE ${active} AND ends<=${today}+7)::int expiring,
      coalesce(sum((data->>'amount')::bigint) FILTER(WHERE date_trunc('month',confirmed_at AT TIME ZONE 'America/Santiago')=date_trunc('month',${today})),0)::text revenue,
      ${today}::text today FROM findi.ad_campaigns`);
    const { rows } = await s.pool.query(
      `WITH page AS (SELECT c.updated,c.store_id,c.reason,c.stage,${state} AS status,c.mobile_preview IS NOT NULL OR c.desktop_preview IS NOT NULL AS preview,c.id,c.version,c.data,c.enabled,c.starts::text AS start,c.ends::text AS finish,
      c.confirmed_at,c.confirmed_by,count(*) OVER()::int total
      FROM findi.ad_campaigns c WHERE stage<>'draft' AND ($3='' OR ${state}=$3) AND strpos(lower(concat_ws(' ',data->>'name',data->>'company',c.id)),lower($1))>0
      ORDER BY c.updated DESC,c.id LIMIT 15 OFFSET $2)
      SELECT c.*,m.* FROM page c LEFT JOIN LATERAL (
        SELECT sum(views)::int views,sum(clicks)::int clicks,sum(whatsapp)::int whatsapp FROM findi.ad_metrics WHERE campaign=c.id::text
      ) m ON true ORDER BY c.updated DESC,c.id`,
      [text(b.search, 100), page * 15, text(b.status, 60)],
    );
    const own = (
      await s.pool.query(
        "SELECT campaign,sum(views)::int views,sum(clicks)::int clicks FROM findi.ad_metrics WHERE campaign LIKE 'house-%' GROUP BY campaign",
      )
    ).rows;
    return { settings: await config(s), stats, own, rows, total: rows[0]?.total || 0 };
  }
  requireFields(b.action === 'save');
  const key = b.id ? id(b.id) : randomUUID();
  const d = {
    name: text(b.name, 100),
    company: text(b.company, 100),
    contact: text(b.contact, 150),
    notes: text(b.notes, 500),
    mobile: text(b.mobile, 500),
    desktop: text(b.desktop, 500),
    target: b.target === 'whatsapp' ? 'whatsapp' : 'web',
    phone: text(b.phone, 30),
    message: text(b.message, 300),
    url: text(b.url, 1500),
    region: text(b.region, 100),
    make: text(b.make, 80),
    category: text(b.category, 80),
    weight: b.weight,
    amount: b.amount,
    payment: b.payment,
  };
  requireFields(
    d.name &&
      d.company &&
      validNumber(d.weight, 1, 5) &&
      validNumber(d.amount, 0, 2000000000) &&
      ['pending', 'transfer', 'courtesy'].includes(d.payment),
  );
  if (d.payment === 'courtesy') d.amount = 0;
  if (d.payment === 'transfer') requireFields(d.amount > 0, 'Indica el monto recibido.');
  for (const kind of ['mobile', 'desktop'] as const) {
    const url = d[kind];
    const prefix = imageStorageConfig().publicBaseUrl + '/ads/' + kind + '/';
    if (url)
      requireFields(
        url.startsWith(prefix) && /^[a-f0-9-]{36}\/detalle\.webp$/.test(url.slice(prefix.length)),
        'Vuelve a subir la imagen.',
      );
  }
  const reason = text(b.reason, 400);
  const enabled = b.enabled === true && !reason;
  const start = text(b.start, 10) || null,
    end = text(b.finish, 10) || null;
  for (const date of [start, end])
    if (date)
      requireFields(
        /^\d{4}-\d\d-\d\d$/.test(date) &&
          Number.isFinite(Date.parse(date)) &&
          new Date(date).toISOString().slice(0, 10) === date,
        'Fecha inválida.',
      );
  requireFields(!start || !end || start <= end, 'El término debe ser posterior o igual al inicio.');
  if (enabled) {
    requireFields(
      start && end && d.payment !== 'pending',
      'Completa las fechas, ambos banners y la confirmación de pago o cortesía.',
    );
    destination(d);
  }
  return s.tx(async (c) => {
    const old = await s.one('SELECT * FROM findi.ad_campaigns WHERE id=$1 FOR UPDATE', [key], c);
    requireFields(
      b.id ? old && old.version === b.version : !old,
      'La campaña cambió. Vuelve a abrirla.',
    );
    const paid = d.payment === 'transfer';
    if (old?.confirmed_at)
      requireFields(
        paid && old.data.amount === d.amount && old.data.company === d.company,
        'La transferencia ya está registrada. Crea otra campaña para una nueva venta.',
      );
    if (paid && !old?.confirmed_at)
      requireFields(b.confirm === true, 'Confirma que recibiste la transferencia fuera de Trovio.');
    const storeId = old ? old.store_id : text(b.store_id, 150) || null;
    if (storeId && !old) {
      const shop = await s.one(
        "SELECT business_name FROM findi.stores WHERE id=$1 AND auto_status='activo' FOR UPDATE",
        [storeId],
        c,
      );
      requireFields(shop);
      d.company = shop.business_name;
      if (d.payment === 'pending')
        requireFields(
          (
            await s.one(
              "SELECT count(*) n FROM findi.ad_campaigns WHERE store_id=$1 AND data->>'payment'='pending'",
              [storeId],
              c,
            )
          ).n < 3,
        );
    }
    if(enabled)requireFields((d.mobile||old?.mobile_preview)&&(d.desktop||old?.desktop_preview),'Faltan los banners.');
    const previews: any = {};
    for (const k of ['mobile', 'desktop'] as const) {
      const bytes = old?.[k + '_preview'];
      if (enabled && bytes && !d[k]) {
        d[k] = (await uploadProductImage(Buffer.from(bytes), 'image/webp', 'ads/' + k)).storageImageUrl;
      }
      previews[k] = d[k] ? null : bytes || null;
    }

    const stage = reason
      ? 'rejected'
      : enabled
        ? 'approved'
        : old?.enabled || old?.stage === 'paused'
          ? 'paused'
          : 'review';
    const values = [
      key,
      d,
      start,
      end,
      enabled,
      paid ? old?.confirmed_at || new Date() : null,
      paid ? old?.confirmed_by || a.uid : null,
      storeId,
      stage,
      reason,
      previews.mobile,
      previews.desktop,
    ];
    await c.query(
      old
        ? `UPDATE findi.ad_campaigns SET store_id=$8,stage=$9,reason=$10,mobile_preview=$11,desktop_preview=$12,data=$2,starts=$3,ends=$4,enabled=$5,confirmed_at=$6,confirmed_by=$7,version=version+1,updated=now() WHERE id=$1`
        : 'INSERT INTO findi.ad_campaigns(id,data,starts,ends,enabled,confirmed_at,confirmed_by,store_id,stage,reason,mobile_preview,desktop_preview) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      values,
    );
    await s.audit(a, 'ad_campaign', key, d.payment + ' ' + d.amount + ' ' + (enabled ? 'on' : 'off'), c);
    return { id: key };
  });
}

export async function adFeed(s: AutoService, q: any) {
  const context = ['region', 'make', 'category'].map((k) => normalize(q[k]));
  const { config: cfg, rows } = await s.one(
    `
    SELECT config,coalesce((SELECT json_agg(selected) FROM (
    SELECT id,data,ends::text finish FROM findi.ad_campaigns c WHERE (config->>'commercial')::boolean AND ${active} AND (store_id IS NULL OR EXISTS(SELECT 1 FROM findi.stores st WHERE st.id=c.store_id AND st.auto_status='activo'))
    ORDER BY (CASE WHEN (config->>'targeted')::boolean THEN
      (CASE WHEN $1<>'' AND findi.auto_normalize(data->>'region')=$1 THEN 1 ELSE 0 END+
       CASE WHEN $2<>'' AND findi.auto_normalize(data->>'make')=$2 THEN 1 ELSE 0 END+
       CASE WHEN $3<>'' AND findi.auto_normalize(data->>'category')=$3 THEN 1 ELSE 0 END)
      ELSE 0 END + 1) * (data->>'weight')::int * (CASE WHEN ends<=${today}+2 THEN 1.15 ELSE 1 END)
        / (1+ln(1+coalesce((SELECT views FROM findi.ad_metrics WHERE campaign=c.id::text AND day=${today}),0)))
        / (-ln(greatest(random(),0.000001))) DESC
    LIMIT (config->>'slots')::int - CASE WHEN (config->>'house')::boolean THEN
      ceil((config->>'slots')::int*(config->>'reserve')::int/100.0)::int ELSE 0 END
    ) selected),'[]'::json) AS rows FROM findi.ad_settings`,
    context,
  );
  const slides: any[] = rows.map(({ id, data: d, finish }: any) => ({
    id,
    company: d.company,
    mobile: d.mobile,
    desktop: d.desktop,
    href: destination(d),
    finish,
  }));
  if (cfg.house) {
    const count = Math.min(house.length, cfg.slots - slides.length);
    const first = Math.floor(Math.random() * house.length);
    for (let i = 0; i < count; i++) slides.push({ id: house[(first + i) % house.length] });
  }
  for (let i = slides.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [slides[i], slides[j]] = [slides[j], slides[i]];
  }
  return { slides, seconds: cfg.seconds, link: cfg.link };
}

export async function countAds(s: AutoService, b: any) {
  requireFields(
    b.consent === 'visits-v1' && Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 5,
  );
  const rows = b.rows.map((r: any) => ({
    campaign: house.includes(r.id) ? r.id : id(r.id),
    views: r.view === true ? 1 : 0,
    clicks: r.click === true ? 1 : 0,
  }));
  requireFields(new Set(rows.map((r: any) => r.campaign)).size === rows.length);
  await s.pool.query(
    `INSERT INTO findi.ad_metrics AS m(day,campaign,views,clicks,whatsapp)
    SELECT ${today},r.campaign,r.views,r.clicks,CASE WHEN c.data->>'target'='whatsapp' THEN r.clicks ELSE 0 END
    FROM jsonb_to_recordset($1::jsonb) r(campaign text,views int,clicks int)
    LEFT JOIN findi.ad_campaigns c ON c.id::text=r.campaign AND ${active}
    WHERE c.id IS NOT NULL OR r.campaign LIKE 'house-%'
    ON CONFLICT(campaign,day) DO UPDATE SET views=m.views+excluded.views,clicks=m.clicks+excluded.clicks,whatsapp=m.whatsapp+excluded.whatsapp`,
    [JSON.stringify(rows)],
  );
  return { ok: true };
}

function tariff(cfg: any) {
  const { price, discount } = cfg;
  return { price, discount, amount: Math.round((price * (100 - discount)) / 100) };
}
export async function adPrices(s: AutoService) {
  return tariff(await config(s));
}

const state = `CASE WHEN stage='rejected' THEN 'Rechazada'
 WHEN stage='draft' THEN 'Borrador'
 WHEN data->>'payment'='pending' THEN 'Pendiente de transferencia'
 WHEN stage='paused' THEN 'Pausada'
 WHEN NOT enabled THEN 'En revisión'
 WHEN ends<${today} THEN 'Finalizada'
 WHEN starts>${today} THEN 'Programada' ELSE 'Activa' END`;

async function preview(value: unknown, ratio: number) {
  if (!value) return null;
  requireFields(typeof value === 'string' && value.length < 1500000);
  const { default: sharp } = await import('sharp');
  const input = sharp(Buffer.from(String(value), 'base64'), { limitInputPixels: 4000000 });
  const m = await input.metadata().catch(() => null);
  requireFields(
    m?.width &&
      m.height &&
      ['jpeg', 'webp', 'png'].includes(m.format) &&
      Math.abs(m.width / m.height - ratio) < 0.04,
    'Revisa el formato y las proporciones del banner.',
  );
  return input
    .resize({ width: ratio === 3 ? 1080 : 1920, withoutEnlargement: true })
    .webp({ quality: 87 })
    .toBuffer();
}

async function privateImages(s: AutoService, b: any, store?: string) {
  const row = await s.one(
    'SELECT mobile_preview,desktop_preview FROM findi.ad_campaigns WHERE id=$1 AND ($2::text IS NULL OR store_id=$2)',
    [id(b.id), store ?? null],
  );
  requireFields(row);
  const src = (v: Buffer) => (v ? 'data:image/webp;base64,' + Buffer.from(v).toString('base64') : '');
  return { mobile: src(row.mobile_preview), desktop: src(row.desktop_preview) };
}

export async function sellerAds(s: AutoService, a: Actor, b: any) {
  if (b.action === 'list' || b.action === 'images') {
    const store = await s.one(
      "SELECT id,business_name,public_phone FROM findi.stores WHERE owner_id=$1 AND auto_status='activo' AND business_type IN ('desarmaduria','repuestera','otros')",
      [a.uid],
    );
    if (!store || !a.verified)
      return problem('STORE_FORBIDDEN', 'Verifica tu correo y activa tu negocio.', 403);
    if (b.action === 'images') return privateImages(s, b, store.id);
    const page = Math.min(100000, Math.max(0, parseInt(b.page) || 0));
    const result = await s.one(
      `WITH mine AS (
      SELECT id,version,updated,stage,reason,starts::text AS start,ends::text AS finish,
        mobile_preview IS NOT NULL OR desktop_preview IS NOT NULL AS preview,
        data - 'notes' - 'contact' - 'weight' - 'region' - 'make' - 'category' AS data,${state} AS status
      FROM findi.ad_campaigns WHERE store_id=$1
    ), items AS (SELECT * FROM mine ORDER BY updated DESC,id LIMIT 15 OFFSET $2)
    SELECT config,${today}::text today,(SELECT count(*)::int FROM mine) total,
    (SELECT count(*)::int FROM mine WHERE status='Activa') live,
    (SELECT count(*)::int FROM mine WHERE data->>'payment'='pending') pending,
    (SELECT json_agg(row_to_json(r)) FROM (SELECT i.*,m.* FROM items i LEFT JOIN LATERAL
      (SELECT sum(views)::int views,sum(clicks)::int clicks,sum(whatsapp)::int whatsapp FROM findi.ad_metrics WHERE campaign=i.id::text) m ON true ORDER BY updated DESC,id) r) AS rows
    FROM findi.ad_settings`,
      [store.id, page * 15],
    );
    const { config: cfg, ...summary } = result;
    return { ...summary, rows: summary.rows || [], store, tariff: tariff(cfg) };
  }
  requireFields(['draft', 'submit', 'discard'].includes(b.action));
  const mobile = await preview(b.mobileFile, 3),
    desktop = await preview(b.desktopFile, 6);
  return s.tx(async (c) => {
    const store = await s.owner(a, undefined, true, c);
    requireFields(store.auto_status === 'activo');
    const old =
      b.id || b.renew
        ? await s.one(
            'SELECT * FROM findi.ad_campaigns WHERE id=$1 AND store_id=$2 FOR UPDATE',
            [id(b.id || b.renew), store.id],
            c,
          )
        : null;
    if (b.id || b.renew)
      requireFields(
        old && old.version === b.version && !(b.id && b.renew),
        'Actualiza la lista y vuelve a intentarlo.',
      );
    if (b.action === 'discard') {
      requireFields(b.id && old.data.payment === 'pending');
      await c.query('DELETE FROM findi.ad_campaigns WHERE id=$1', [old.id]);
      return { discarded: true };
    }
    const key = b.id ? old.id : randomUUID();
    if (!b.id) {
      const count = await s.one(
        "SELECT count(*)::int n FROM findi.ad_campaigns WHERE store_id=$1 AND data->>'payment'='pending'",
        [store.id],
        c,
      );
      requireFields(count.n < 3, 'Ya tienes tres anuncios pendientes. Elimina uno o coordina el pago.');
    }
    const cfg = await s.one('SELECT config,' + today + '::text AS today FROM findi.ad_settings', [], c);
    const base = old?.data;
    const d = {
      ...base,
      name: text(b.name, 100),
      company: b.id ? base.company : store.business_name,
      contact: b.id ? base.contact : store.public_phone,
      notes: b.id ? base.notes : '',
      weight: b.id ? base.weight : 1,
      payment: b.id ? base.payment : 'pending',
      amount: b.id ? base.amount : tariff(cfg.config).amount,
      target: b.target === 'whatsapp' ? 'whatsapp' : 'web',
      phone: text(b.phone, 30),
      message: text(b.message, 300),
      url:
        b.target === 'profile'
          ? 'https://trovio.cl/negocios/' + encodeURIComponent(store.id)
          : text(b.url, 1500),
      mobile: mobile ? '' : base?.mobile || '',
      desktop: desktop ? '' : base?.desktop || '',
    };
    requireFields(d.name, 'Ingresa el nombre de la campaña.');
    const m = mobile || old?.mobile_preview || null,
      desk = desktop || old?.desktop_preview || null;
    const stage = b.action === 'draft' ? 'draft' : 'review';
    if (stage === 'review') {
      requireFields((m || d.mobile) && (desk || d.desktop), 'Carga ambos banners.');
      destination(d);
    }
    if (!b.id && b.quoted !== undefined)
      requireFields(
        b.quoted === d.amount,
        'La tarifa cambió. Actualiza la página para revisar el precio.',
      );
    const start = text(b.start, 10) || cfg.today;
    const fixed = b.id && base.payment !== 'pending';
    requireFields(
      fixed || (/^\d{4}-\d\d-\d\d$/.test(start) && start >= cfg.today),
      'Elige una fecha desde hoy.',
    );
    if (b.id) {
      await c.query(
        `UPDATE findi.ad_campaigns SET data=$2,stage=$3,mobile_preview=$4,desktop_preview=$5,
       starts=CASE WHEN $7 THEN starts ELSE $6::date END,ends=CASE WHEN $7 THEN ends ELSE $6::date+29 END,
       reason=NULL,enabled=false,updated=now(),version=version+1 WHERE id=$1`,
        [key, d, stage, m, desk, start, fixed],
      );
    } else {
      await c.query(
        `INSERT INTO findi.ad_campaigns(id,data,stage,mobile_preview,desktop_preview,starts,ends,store_id)
       VALUES($1,$2,$3,$4,$5,$6::date,$6::date+29,$7)`,
        [key, d, stage, m, desk, start, store.id],
      );
    }
    return { id: key, amount: d.amount };
  });
}
