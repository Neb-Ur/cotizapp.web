import { isFounder } from './seller-plans.js';
import { verificationMail } from './resend.js';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { id, problem, requireFields, text } from './domain.js';
import type { Actor, AutoService, Connection } from './service.js';
import { prepareProductImage } from '../services/image-storage.service.js';

const open = ['esperando', 'avisado', 'revision'];

const mac = (key: string, value: string) =>
  createHmac('sha256', key).update(value).digest('hex');
function code(secret: string, r: any) {
  return (
    'TRV-' +
    String(
      parseInt(mac(secret, r.store_id + ':' + r.id).slice(0, 12), 16) % 1000000,
    ).padStart(6, '0')
  );
}
async function key(s: AutoService, c: Connection) {
  const prior = await s.one('SELECT secret FROM findi.review_key', [], c);
  if (prior) return prior.secret as string;
  await c.query(
    'INSERT INTO findi.review_key VALUES(true,$1) ON CONFLICT DO NOTHING',
    [randomBytes(32).toString('hex')],
  );
  return (await s.one('SELECT secret FROM findi.review_key', [], c))
    .secret as string;
}
function status(r: any) {
  return ['esperando', 'avisado'].includes(r.status) &&
    Date.parse(r.expires_at) <= Date.now()
    ? 'expirado'
    : r.status;
}
export async function invalidate(c: Connection, store: string) {
  await c.query(
    `UPDATE findi.store_reviews SET status='invalidado',used_at=now() WHERE store_id=$1 AND (status IN ('esperando','avisado','revision') OR (status='expirado' AND used_at IS NULL))`,
    [store],
  );
}
function identity(s: any) {
  return (
    s.auto_private.pendingIdentity || {
      name: s.business_name,
      phone: s.public_phone,
      commune: s.commune,
      city: s.city,
      region: s.region,
      address: s.auto_private.address,
      location: s.auto_private.location,
      responsibleName: s.auto_responsible_name,
      responsibleRut: s.auto_responsible_rut,
      type: s.business_type,
      whatsapp: s.auto_profile.whatsapp,
    }
  );
}
function ready(s: any) {
  const i = identity(s);
  return !!(
    s.auto_email_verified_at &&
    i.name &&
    i.phone &&
    i.address?.trim().length >= 5 &&
    Number.isFinite(i.location?.latitude) &&
    Number.isFinite(i.location?.longitude) &&
    i.region &&
    i.commune &&
    i.city &&
    i.responsibleName &&
    i.responsibleRut
  );
}
function businessStatus(store: any, latest: any) {
  return !store
    ? undefined
    : store.auto_status === 'suspendido'
      ? 'suspendido'
      : store.auto_verified_at
        ? 'verificado'
        : !ready(store)
          ? 'incompleto'
          : !latest || ['invalidado', 'verificado'].includes(latest.status)
            ? 'sin_verificar'
            : status(latest);
}

// Keep the directory compact. Review notes and evidence stay in the review panel.
export async function directoryReviews(s: AutoService, actor: Actor, ids:string[]) {
  if (!actor.admin) return problem('ADMIN_REQUIRED', 'Acceso restringido.', 403);
  const rows = (await s.pool.query(`
    SELECT DISTINCT ON (store_id) store_id, id, status, method, expires_at
    FROM findi.store_reviews WHERE store_id=ANY($1::text[]) ORDER BY store_id, created_at DESC,id
  `,[ids])).rows;
  const latest = new Map(rows.map(r => [r.store_id, r]));
  const secret = rows.length ? await key(s, s.pool) : '';
  return (store: any) => {
    const r = latest.get(store.id);
    return {
      verificationStatus: businessStatus(store, r),
      lastReview: r ? {
        code: code(secret, r),
        status: status(r),
        method: r.method,
        expiresAt: r.expires_at,
      } : null,
    };
  };
}

export async function reviews(s: AutoService, a: Actor, admin = false, query:any={}) {
  if (admin && !a.admin)
    return problem('ADMIN_REQUIRED', 'Acceso restringido.', 403);
  const store = admin ? null : await s.owner(a);
  if (!a.verified)
    return problem('EMAIL_UNVERIFIED', 'Verifica tu correo.', 403);
  const secret = await key(s, s.pool);
  if (admin) await s.audit(a, 'view_verification_queue', 'businesses');
  const clean=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
  const search=clean(String(query.search||'').slice(0,120));
  const counts:Record<string,number>={};
  const seen=new Set<string>();
  const items:any[]=[];
  const page=Math.max(0,parseInt(query.page)||0);
  let total=0,latest:any;
  const summarize=(r:any)=>{
      const summary = {
        id: r.id,
        method: r.method,
        status: status(r),
        superseded: !!r.used_at && r.status === 'expirado',
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        submittedAt: r.submitted_at,
        receivedAt: r.received_at,
        reviewedAt: r.reviewed_at,
        reason: r.reason,
        code:
          admin || ['esperando', 'avisado'].includes(status(r))
            ? code(secret, r)
            : undefined,
      };
      if (!admin) return summary;
      return {
        ...summary,
        storeId: r.store_id,
        storeStatus: r.auto_status,
        currentApproval:
          r.status === 'verificado' &&
          !!r.auto_verified_at &&
          Date.parse(r.reviewed_at) === Date.parse(r.auto_verified_at),
        identity: identity({
          ...r,
          auto_private: {
            pendingIdentity: r.pending,
            address: r.address,
            location: r.location,
          },
        }),
        email: r.email,
        profile: r.auto_profile,
        notes: r.notes,
        checks: r.checklist,
        reviewer: r.reviewed_by,
        receiver: r.received_by,
      };
  };
  for(let start=0;;start+=200){
  const rows = (
    await s.pool.query(
      `SELECT r.*,b.auto_verified_at,b.business_name,b.auto_status,b.public_phone,b.region,b.city,b.commune,b.auto_responsible_name,b.auto_responsible_rut,b.business_type,b.auto_profile,b.auto_email_verified_at,b.auto_private->'pendingIdentity' AS pending,b.auto_private->'address' AS address,b.auto_private->'location' AS location,u.email FROM findi.store_reviews r JOIN findi.stores b ON b.id=r.store_id JOIN findi.users u ON u.id=b.owner_id WHERE ($1::text IS NULL OR r.store_id=$1) ORDER BY r.created_at DESC,r.id LIMIT 200 OFFSET $2`,
      [store?.id || (admin && typeof query.store==="string" && query.store || null),start],
    )
  ).rows;
    latest??=rows[0];
    for(const row of rows){
      const r:any=summarize(row);
      if(!admin){items.push(r);continue;}
      if(!seen.has(r.storeId)){
        seen.add(r.storeId);
        if(r.storeStatus!=='suspendido' && (r.status!=='verificado'||r.currentApproval))
          counts[r.status]=(counts[r.status]||0)+1;
      }
      if((query.method && query.method!==r.method)||(query.state && query.state!==r.status)||
        (query.day && new Date(r.createdAt).toLocaleDateString('sv-SE',{timeZone:'America/Santiago'})!==query.day)||
        (search && !clean([r.code,r.email,...Object.values(r.identity)].join(' ')).includes(search)))continue;
      if(total++>=page*20 && items.length<20)items.push(r);
    }
    if(rows.length<200)break;
  }
  return {verificationStatus:businessStatus(store,latest),verified:!!store?.auto_verified_at,
    ready:store?ready(store):undefined,items,...(admin?{total,counts}:{})};

}
export async function requestReview(s: AutoService, a: Actor, input: any) {
  return s.tx(async (c) => {
    const b = await s.owner(a, undefined, true, c);
    requireFields(
      ready(b) && !b.auto_verified_at,
      'Completa el perfil, dirección, ubicación GPS y responsable antes de solicitar la verificación.',
    );
    const r = await s.one(
      'SELECT * FROM findi.store_reviews WHERE store_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [b.id],
      c,
    );
    if (input?.action === 'sent') {
      requireFields(
        r && r.id === input.id && status(r) === 'esperando',
        'Código vencido o ya informado.',
      );
      await c.query(
        "UPDATE findi.store_reviews SET submitted_at=now(),status='avisado' WHERE id=$1",
        [r.id],
      );
      await s.audit(a, 'verification_sent', r.id, b.id, c);
      return { saved: true };
    }
    requireFields(
      ['video', 'videollamada', 'visita'].includes(input?.method),
      'Selecciona un método de verificación.',
    );
    requireFields(
      !r || !open.includes(status(r)),
      'Ya hay una solicitud vigente.',
    );
    if (r && status(r) === 'expirado')
      await c.query(
        "UPDATE findi.store_reviews SET status='expirado',used_at=now() WHERE id=$1",
        [r.id],
      );
    const secret = await key(s, c);
    for (let attempt = 0; attempt < 12; attempt++) {
      const row = { store_id: b.id, id: randomUUID() };
      const value = code(secret, row);
      const saved = await s.one(
        `INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status) VALUES($1,$2,$3,$4,now()+interval '24 hours','esperando') ON CONFLICT(code_hash) DO NOTHING RETURNING id`,
        [row.id, b.id, input.method, mac(secret, value)],
        c,
      );
      if (!saved) continue;
      await c.query(
        `UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{activeVerificationId}',to_jsonb($2::text)) WHERE id=$1`,
        [b.id, row.id],
      );
      await verificationMail(s, c, 'solicitud', row.id, b.owner_id);
      await s.audit(a, 'verification_requested', row.id, b.id, c);
      return { id: row.id, code: value };
    }
    return problem('CODE_UNAVAILABLE', 'Vuelve a intentarlo.', 503);
  });
}
export async function decide(s: AutoService, a: Actor, input: any) {
  if (!a.admin || !a.verified)
    return problem('ADMIN_REQUIRED', 'Acceso restringido.', 403);
  requireFields(
    ['revision', 'verificado', 'rechazado'].includes(input?.action),
    'Acción de verificación no disponible.',
  );
  return s.tx(async (c) => {
    const b = await s.one(
      `SELECT s.* FROM findi.stores s JOIN findi.store_reviews r ON r.store_id=s.id WHERE r.id=$1 FOR UPDATE OF s`,
      [id(input?.id)],
      c,
    );
    requireFields(
      b && b.owner_id !== a.uid && b.auto_status !== 'suspendido' && ready(b),
      'Negocio no habilitado para revisión.',
    );
    const r = await s.one(
      'SELECT * FROM findi.store_reviews WHERE id=$1 FOR UPDATE',
      [input.id],
      c,
    );
    const action = input.action,
      notes = text(input.notes, 1200),
      reason = text(input.reason, 600);

    if (action === 'revision') {
      const received = Date.parse(input.receivedAt);
      requireFields(
        ['esperando', 'avisado', 'expirado'].includes(r.status) &&
          !r.used_at &&
          input.senderChecked === true &&
          received >= Date.parse(r.created_at) &&
          received <= Date.now() &&
          received < Date.parse(r.expires_at),
        'Comprueba el remitente y la fecha de recepción dentro de las 24 horas.',
      );
      const secret = await key(s, c);
      requireFields(
        mac(secret, text(input.code, 20)) === r.code_hash,
        'El código recibido no coincide.',
      );
      requireFields(
        (
          await s.one(
            'SELECT id FROM findi.store_reviews WHERE store_id=$1 ORDER BY created_at DESC LIMIT 1',
            [b.id],
            c,
          )
        )?.id === r.id,
        'Hay una solicitud más reciente.',
      );
      await c.query(
        `UPDATE findi.store_reviews SET received_at=$2,received_by=$3,sender_checked=true,status='revision',notes=$4 WHERE id=$1`,
        [r.id, new Date(received), a.uid, notes],
      );
    } else {
      requireFields(
        r.status === 'revision' &&
          r.received_at &&
          !r.used_at,
        'Primero confirma la evidencia.',
      );
      if (action === 'verificado') {
        requireFields(
          Array.isArray(input.checks) &&
            input.checks.length === 7 &&
            input.checks.every((x: any) => x === true),
          'Completa las siete comprobaciones.',
        );
        const i = identity(b);
        const priv = {
          ...b.auto_private,
          address: i.address,
          location: i.location,
        };
        const profile = {
          ...b.auto_profile,
          verificationMethod: r.method,
          whatsapp: !!i.whatsapp,
        };
        if (priv.pendingIdentity) {
          profile.address = i.publishLocation ? i.address : '';
          profile.location = i.publishLocation ? i.location : null;
        }
        delete priv.pendingIdentity;
        priv.verifiedBy = a.uid;
        priv.activeVerificationId = r.id;
        priv.verificationExpiresAt = null;
        await c.query(
          `UPDATE findi.stores SET business_name=$2,business_type=$3,public_phone=$4,commune=$5,city=$6,auto_responsible_name=$7,auto_responsible_rut=$8,auto_profile=$9,auto_private=$10,auto_verified_at=now(),auto_status=CASE WHEN auto_status='pausado' THEN 'pausado' ELSE 'activo' END,auto_revision=auto_revision+1 WHERE id=$1`,
          [
            b.id,
            i.name,
            i.type,
            i.phone,
            i.commune,
            i.city,
            i.responsibleName,
            i.responsibleRut,
            profile,
            priv,
          ],
        );
      } else requireFields(reason, 'Explica el motivo al negocio.');
      await c.query(
        `UPDATE findi.store_reviews SET reviewed_at=now(),used_at=now(),reviewed_by=$2,status=$3,notes=$4,reason=$5,checklist=$6 WHERE id=$1`,
        [
          r.id,
          a.uid,
          action,
          notes,
          action === 'verificado' ? '' : reason,
          JSON.stringify(input.checks || []),
        ],
      );
    }
    if (action === 'verificado' || action === 'rechazado')
      await verificationMail(s, c, action, r.id, b.owner_id);
    await s.audit(a, 'verification_' + action, r.id, reason, c);
    return { saved: true };
  });
}

export async function photo(
  s: AutoService,
  a: Actor,
  kind: string,
  imageId: string,
  body?: Buffer,
  mime = '',
) {
  requireFields(
    ['avatar', 'logo', 'portada', 'adicional', 'fachada', 'interior'].includes(
      kind,
    ) && a.verified,
    'Verifica tu correo y selecciona un tipo de foto.',
  );
  requireFields(
    !body || !['fachada', 'interior'].includes(kind),
    'Envía las fotos de verificación por WhatsApp.',
  );
  id(imageId);
  const image = body ? await prepareProductImage(body, mime) : null;
  if (image)
    requireFields(
      image.main.length <= 1500000,
      'La imagen es demasiado grande.',
    );
  return s.tx(async (c) => {
    const b = kind === 'avatar' ? null : await s.owner(a, undefined, true, c);
    await c.query('SELECT id FROM findi.users WHERE id=$1 FOR UPDATE', [a.uid]);
    let gallery: any[] = b?.auto_profile.gallery || [];
    if (!image) {
      requireFields(
        kind === 'avatar' ||
          gallery.some((x) => x.id === imageId && x.kind === kind),
        'Foto no encontrada.',
      );
      await c.query(
        'DELETE FROM findi.store_images WHERE id=$1 AND owner_id=$2 AND kind=$3',
        [imageId, a.uid, kind],
      );
      gallery = gallery.filter((x) => x.id !== imageId);
    } else {
      if (kind !== 'adicional') {
        await c.query(
          'DELETE FROM findi.store_images WHERE owner_id=$1 AND kind=$2',
          [a.uid, kind],
        );
        gallery = gallery.filter((x) => x.kind !== kind);
      }
      requireFields(isFounder(b?.auto_private) || gallery.length < 10, 'Máximo diez fotos por negocio.');
      await c.query(
        'INSERT INTO findi.store_images(id,owner_id,store_id,kind,image,thumb) VALUES($1,$2,$3,$4,$5,$6)',
        [imageId, a.uid, b?.id || null, kind, image.main, image.thumbnail],
      );
      gallery.push({
        id: imageId,
        kind,
        url: '/api/auto/store-images/' + imageId,
      });
    }
    if (b) {
      const critical = ['fachada', 'interior'].includes(kind);
      if (critical) await invalidate(c, b.id);
      await c.query(
        'UPDATE findi.stores SET auto_profile=$2,auto_verified_at=CASE WHEN $3 THEN NULL ELSE auto_verified_at END,auto_revision=auto_revision+1 WHERE id=$1',
        [b.id, { ...b.auto_profile, gallery }, critical],
      );
    }
    await s.audit(
      a,
      image ? 'upload_profile_image' : 'remove_profile_image',
      imageId,
      kind,
      c,
    );
    return { id: imageId };
  });
}
