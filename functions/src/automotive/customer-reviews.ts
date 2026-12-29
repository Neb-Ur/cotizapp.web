import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { id, problem, requireFields, text } from './domain.js';
import type { Actor, AutoService } from './service.js';

export async function submitRating(service: AutoService, actor: Actor, input: any) {
  if (!actor.verified) problem('EMAIL_UNVERIFIED','Verifica tu correo para reseñar.',403);
  const body = text(input.body,1501);
  requireFields(Number.isInteger(input.stars) && input.stars >= 1 && input.stars <= 5 &&
    ['Atención','Compra'].includes(input.experience) && body.length >= 30 && body.length <= 1500 &&
    input.confirmed === true, 'Confirma tu experiencia, puntaje y comentario de 30 a 1500 caracteres.');
  const store = await service.one(`SELECT s.id,s.owner_id FROM findi.stores s WHERE s.id=$1 AND ${service.eligible()}`,[text(input.store,160)]);
  if (!store || store.owner_id === actor.uid) problem('RATING_FORBIDDEN','No puedes reseñar este negocio.',403);
  const source = typeof input.photo === 'string' ? input.photo : '';
  const name = text(input.authorName,61);
  requireFields(name.length >= 2 && name.length <= 60 && /\p{L}/u.test(name) && !/[@<>]|https?:|\d{5}/i.test(name),
    'Indica un nombre público de 2 a 60 caracteres sin datos de contacto.');
  let photo: Buffer | null = null;
  if (source) {
    requireFields(source.length > 0 && source.length <= 240000 && /^[A-Za-z0-9+/]+=*$/.test(source),'Adjunta una foto válida.');
    const image = sharp(Buffer.from(source,'base64'),{limitInputPixels: 4000000});
    const meta = await image.metadata().catch(()=>null);
    requireFields(meta?.format === 'jpeg' && Math.min(meta.width,meta.height) >= 120,'Usa una foto JPG de al menos 120 px por lado.');
    photo = await image.rotate().resize({width:960,height:960,fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer().catch(()=>null);
    requireFields(!!photo && photo.length <= 350000,'No se pudo procesar la foto.');
  }
  const row = await service.one(`INSERT INTO findi.customer_reviews(id,store_id,author_id,stars,experience,body,photo,consent,author_name)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`,
    [randomUUID(),store.id,actor.uid,input.stars,input.experience,body,photo,!!photo && input.consent === true,name]);
  if (!row) problem('RATING_PENDING','Ya tienes una reseña pendiente en este negocio.',409);
  return row;
}

export async function ratings(service: AutoService, scope: 'admin'|'mine'|'seller'|'public', query: any, actor?: Actor) {
  const admin = scope === 'admin';
  const seller = scope === 'seller';
  const visible = scope === 'public';
  if ((!visible && !actor) || (admin && !actor?.admin)) problem('FORBIDDEN','Acceso restringido.',403);
  const page = Number(query.page ?? 1);
  requireFields(Number.isSafeInteger(page) && page > 0 && page <= 1000000);
  const store = text(query.store,160);
  const condition = visible ? `r.store_id=$1 AND r.state='publicada' AND ${service.eligible()}` :
    seller ? `s.owner_id=$1 AND (r.state='publicada' OR r.appeal IS NOT NULL)` :
    admin ? `(CASE WHEN r.state='pendiente' OR (r.state='publicada' AND r.appeal IS NOT NULL AND r.resolved_at IS NULL) THEN 'open' ELSE 'history' END)=$1` : 'r.author_id=$1';
  const key = visible ? store : admin ? (query.history==='1'?'history':'open') : actor?.uid;
  const summary = visible ? await service.one(`SELECT count(*)::int total, round(avg(r.stars),1) average
    FROM findi.customer_reviews r JOIN findi.stores s ON s.id=r.store_id WHERE ${condition}`,[key]) : {};
  const rows = (await service.pool.query(`SELECT r.id,r.author_name,s.business_name,r.stars,r.experience,r.body,r.created_at,r.state,
    ${admin || scope==='mine' ? 'r.consent,' : ''}
    ${admin || seller ? 'r.appeal,r.resolved_at,' : ''}
    ${visible ? '' : 'r.decision,'}
    CASE WHEN ${admin || scope==='mine' ? 'true' : "r.show_photo AND r.state='publicada'"} THEN encode(r.photo,'base64') END photo
    FROM findi.customer_reviews r JOIN findi.stores s ON s.id=r.store_id WHERE ${condition}
    ORDER BY r.created_at ${admin && key==='open'?'ASC':'DESC'},r.id LIMIT 7 OFFSET $2`,[key,(page-1)*6])).rows;
  return {...summary,items:rows.slice(0,6),more:rows.length>6};
}

export async function changeRating(service: AutoService, actor: Actor, reference: string, input: any, moderate=false) {
  const reason = text(input.reason,1001);
  const action = input.action;
  if (!actor.verified || (moderate && !actor.admin)) problem('FORBIDDEN','Acceso restringido.',403);
  return service.tx(async connection=>{
    const row = await service.one(`SELECT r.state,r.store_id,r.author_id,r.appeal,r.resolved_at,r.consent,s.owner_id
      FROM findi.customer_reviews r JOIN findi.stores s ON s.id=r.store_id WHERE r.id=$1 FOR UPDATE OF r`,[id(reference)],connection);
    if (!row) problem('NOT_FOUND','Reseña no disponible.',404);
    if (!moderate && action==='appeal' && row.owner_id===actor.uid) {
      requireFields(row.state==='publicada' && !row.appeal && reason.length>=10 && reason.length<=1000,'Escribe entre 10 y 1000 caracteres para una reseña sin apelación previa.');
      await connection.query('UPDATE findi.customer_reviews SET appeal=$2,resolved_at=NULL,decision=NULL WHERE id=$1',[reference,reason]);
    } else if (!moderate && action==='withdraw' && row.author_id===actor.uid) {
      requireFields(['pendiente','publicada'].includes(row.state));
      await connection.query("UPDATE findi.customer_reviews SET state='retirada',resolved_at=now() WHERE id=$1",[reference]);
    } else if (moderate && row.author_id!==actor.uid && row.owner_id!==actor.uid) {
      const pending = row.state==='pendiente';
      requireFields(pending ? ['approve','reject'].includes(action) : row.state==='publicada' &&
        (action==='hide' || (action==='keep' && row.appeal && !row.resolved_at)),'Actualiza la bandeja.');
      requireFields(action==='approve' || (reason.length>=10 && reason.length<=1000),'Explica la decisión en 10 a 1000 caracteres.');
      if (action==='approve') await connection.query(`UPDATE findi.customer_reviews SET state='retirada',resolved_at=now() WHERE store_id=$1 AND author_id=$2 AND state='publicada'`,[row.store_id,row.author_id]);
      const state = action==='reject'?'rechazada':action==='hide'?'oculta':'publicada';
      await connection.query(`UPDATE findi.customer_reviews SET state=$2,decision=$3,resolved_at=now(),
        show_photo=CASE WHEN $4 THEN consent AND $5 ELSE show_photo END WHERE id=$1`,[reference,state,reason,pending,input.publishPhoto===true]);
    } else problem('FORBIDDEN','No puedes gestionar esta reseña.',403);
    await service.audit(actor,`rating_${action}`,reference,moderate?reason:'',connection);
    return {saved:true};
  });
}