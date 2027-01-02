import { randomUUID } from 'node:crypto';
import { id, normalize, problem, requireFields, text } from './domain.js';
import type { Actor,AutoService } from './service.js';
import { imageStorageConfig, uploadProductImage } from '../services/image-storage.service.js';

const today="(now() AT TIME ZONE 'America/Santiago')::date";
const active=`enabled AND ${today} BETWEEN starts AND ends`;
const house=['house-ads','house-business','house-parts'];
const config=async(s:AutoService)=>(await s.one('SELECT config FROM findi.ad_settings')).config;
const validNumber=(n:any,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max;
function destination(d:any){
  if(d.target==='whatsapp'){
    const number=d.phone.replace(/[+ ()-]/g,'');
    requireFields(/^[1-9]\d{7,14}$/.test(number),'Indica el número con código de país.');
    return 'https://wa.me/'+number+'?text='+encodeURIComponent(d.message);
  }
  let u:URL;
  try{u=new URL(d.url);}catch{return problem('URL','Ingresa el enlace completo con https://');}
  requireFields(u.protocol==='https:'&&!u.username&&!u.password,'Usa un enlace HTTPS válido.');
  return u.href;
}

export async function bannerImage(a:Actor,kind:string,body:Buffer,type:string){
  if(!a.admin)return problem('ADMIN_REQUIRED','Solo administración.',403);
  requireFields(['mobile','desktop'].includes(kind)&&Buffer.isBuffer(body)&&body.length<=5242880,'Usa una imagen de hasta 5 MB.');
  const {default:sharp}=await import('sharp');
  const meta=await sharp(body,{limitInputPixels:16000000}).metadata().catch(()=>null);
  const ratio=kind==='mobile'?3:6;
  requireFields(meta?.width && meta.height && Math.abs(meta.width/meta.height-ratio)<0.04,'La proporción debe ser '+ratio+':1.');
  const file=await uploadProductImage(body,type,'ads/'+kind);
  return {url:file.storageImageUrl};
}

export async function adAdmin(s:AutoService,a:Actor,b:any){
  if(!a.admin)return problem('ADMIN_REQUIRED','Solo administración.',403);
  if(b.action==='settings'){
    const {commercial,house,reserve,slots,seconds,link,targeted}=b;
    requireFields([commercial,house,link,targeted].every(x=>typeof x==='boolean')&&validNumber(reserve,1,100)&&validNumber(slots,2,5)&&validNumber(seconds,4,60),'Revisa los porcentajes, espacios y segundos.');
    return s.tx(async c=>{
      await c.query('UPDATE findi.ad_settings SET config=$1',[{commercial,house,reserve,slots,seconds,link,targeted}]);
      await s.audit(a,'ads_settings','home','',c);
      return {ok:true};
    });
  }
  if(b.action==='list'){
    const page=Math.max(0,Math.min(parseInt(b.page)||0,100000));
    const stats=await s.one(`SELECT count(*) FILTER(WHERE ${active})::int live,
      count(*) FILTER(WHERE data->>'payment'='pending')::int pending,
      count(*) FILTER(WHERE ${active} AND ends<=${today}+7)::int expiring,
      coalesce(sum((data->>'amount')::bigint) FILTER(WHERE date_trunc('month',confirmed_at AT TIME ZONE 'America/Santiago')=date_trunc('month',${today})),0)::text revenue,
      ${today}::text today FROM findi.ad_campaigns`);
    const {rows}=await s.pool.query(`SELECT c.id,c.version,c.data,c.enabled,c.starts::text AS start,c.ends::text AS finish,
      c.confirmed_at,c.confirmed_by,m.*,count(*) OVER()::int total
      FROM findi.ad_campaigns c LEFT JOIN LATERAL (
        SELECT sum(views)::int views,sum(clicks)::int clicks,sum(whatsapp)::int whatsapp FROM findi.ad_metrics WHERE campaign=c.id::text
      ) m ON true WHERE strpos(lower(concat_ws(' ',data->>'name',data->>'company')),lower($1))>0
      ORDER BY c.updated DESC,c.id LIMIT 15 OFFSET $2`,[text(b.search,100),page*15]);
    const own=(await s.pool.query("SELECT campaign,sum(views)::int views,sum(clicks)::int clicks FROM findi.ad_metrics WHERE campaign LIKE 'house-%' GROUP BY campaign")).rows;
    return {settings:await config(s),stats,own,rows,total:rows[0]?.total||0};
  }
  requireFields(b.action==='save');
  const key=b.id?id(b.id):randomUUID();
  const d={
    name:text(b.name,100),company:text(b.company,100),contact:text(b.contact,150),notes:text(b.notes,500),
    mobile:text(b.mobile,500),desktop:text(b.desktop,500),target:b.target==='whatsapp'?'whatsapp':'web',
    phone:text(b.phone,30),message:text(b.message,300),url:text(b.url,1500),
    region:text(b.region,100),make:text(b.make,80),category:text(b.category,80),weight:b.weight,
    amount:b.amount,payment:b.payment
  };
  requireFields(d.name&&d.company&&validNumber(d.weight,1,5)&&validNumber(d.amount,0,2000000000)&&['pending','transfer','courtesy'].includes(d.payment));
  if(d.payment==='courtesy')d.amount=0;
  if(d.payment==='transfer')requireFields(d.amount>0,'Indica el monto recibido.');
  for(const kind of ['mobile','desktop'] as const){
    const url=d[kind];
    const prefix=imageStorageConfig().publicBaseUrl+'/ads/'+kind+'/';
    if(url)requireFields(url.startsWith(prefix)&&/^[a-f0-9-]{36}\/detalle\.webp$/.test(url.slice(prefix.length)),'Vuelve a subir la imagen.');
  }
  const enabled=b.enabled===true;
  const start=text(b.start,10)||null,end=text(b.finish,10)||null;
  for(const date of [start,end])if(date)requireFields(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'Fecha inválida.');
  requireFields(!start||!end||start<=end,'El término debe ser posterior o igual al inicio.');
  if(enabled){
    requireFields(start&&end&&d.mobile&&d.desktop&&d.payment!=='pending','Completa las fechas, ambos banners y la confirmación de pago o cortesía.');
    destination(d);
  }
  return s.tx(async c=>{
    const old=await s.one('SELECT * FROM findi.ad_campaigns WHERE id=$1 FOR UPDATE',[key],c);
    requireFields(b.id?old&&old.version===b.version:!old,'La campaña cambió. Vuelve a abrirla.');
    const paid=d.payment==='transfer';
    if(old?.confirmed_at)requireFields(paid&&old.data.amount===d.amount&&old.data.company===d.company,'La transferencia ya está registrada. Crea otra campaña para una nueva venta.');
    if(paid&&!old?.confirmed_at)requireFields(b.confirm===true,'Confirma que recibiste la transferencia fuera de Trovio.');
    const values=[key,d,start,end,enabled,paid?old?.confirmed_at||new Date():null,paid?old?.confirmed_by||a.uid:null];
    await c.query(old?`UPDATE findi.ad_campaigns SET data=$2,starts=$3,ends=$4,enabled=$5,confirmed_at=$6,confirmed_by=$7,version=version+1,updated=now() WHERE id=$1`:
      'INSERT INTO findi.ad_campaigns(id,data,starts,ends,enabled,confirmed_at,confirmed_by) VALUES($1,$2,$3,$4,$5,$6,$7)',values);
    await s.audit(a,'ad_campaign',key,d.payment+' '+d.amount+' '+(enabled?'on':'off'),c);
    return {id:key};
  });
}

export async function adFeed(s:AutoService,q:any){
  const cfg=await config(s);
  const own=cfg.house?Math.ceil(cfg.slots*cfg.reserve/100):0;
  const limit=cfg.slots-own;
  const context=['region','make','category'].map(k=>normalize(q[k]));
  const rows=cfg.commercial&&limit?(await s.pool.query(`
    SELECT id,data,ends::text finish FROM findi.ad_campaigns c WHERE ${active}
    ORDER BY (CASE WHEN $1 THEN
      (CASE WHEN $2<>'' AND findi.auto_normalize(data->>'region')=$2 THEN 1 ELSE 0 END+
       CASE WHEN $3<>'' AND findi.auto_normalize(data->>'make')=$3 THEN 1 ELSE 0 END+
       CASE WHEN $4<>'' AND findi.auto_normalize(data->>'category')=$4 THEN 1 ELSE 0 END)
      ELSE 0 END + 1) * (data->>'weight')::int * (CASE WHEN ends<=${today}+2 THEN 1.15 ELSE 1 END)
        / (1+ln(1+coalesce((SELECT views FROM findi.ad_metrics WHERE campaign=c.id::text AND day=${today}),0)))
        / (-ln(greatest(random(),0.000001))) DESC
    LIMIT $5`,[cfg.targeted,...context,limit])).rows:[];
  const slides:any[]=rows.map(({id,data:d,finish})=>({id,company:d.company,mobile:d.mobile,desktop:d.desktop,href:destination(d),finish}));
  if(cfg.house){
    const count=Math.min(house.length,cfg.slots-slides.length);
    const first=Math.floor(Math.random()*house.length);
    for(let i=0;i<count;i++)slides.push({id:house[(first+i)%house.length]});
  }
  for(let i=slides.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [slides[i],slides[j]]=[slides[j],slides[i]];
  }
  return {slides,seconds:cfg.seconds,link:cfg.link};
}

export async function countAds(s:AutoService,b:any){
  requireFields(b.consent==='visits-v1'&&Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=5);
  const rows=b.rows.map((r:any)=>({campaign:house.includes(r.id)?r.id:id(r.id),views:r.view===true?1:0,clicks:r.click===true?1:0}));
  requireFields(new Set(rows.map((r:any)=>r.campaign)).size===rows.length);
  await s.pool.query(`INSERT INTO findi.ad_metrics AS m(day,campaign,views,clicks,whatsapp)
    SELECT ${today},r.campaign,r.views,r.clicks,CASE WHEN c.data->>'target'='whatsapp' THEN r.clicks ELSE 0 END
    FROM jsonb_to_recordset($1::jsonb) r(campaign text,views int,clicks int)
    LEFT JOIN findi.ad_campaigns c ON c.id::text=r.campaign AND ${active}
    WHERE c.id IS NOT NULL OR r.campaign LIKE 'house-%'
    ON CONFLICT(campaign,day) DO UPDATE SET views=m.views+excluded.views,clicks=m.clicks+excluded.clicks,whatsapp=m.whatsapp+excluded.whatsapp`,[JSON.stringify(rows)]);
  return {ok:true};
}
