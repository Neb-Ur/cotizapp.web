import {eligible,publicPrice,ageFields} from './index-policy.js';
import {externalFrom,externalPart} from './external.js';
import { prepareProductImage } from '../services/image-storage.service.js';
import { supportTopics } from './support-topics.js';
import { rankSearch } from './search-ranking.js';
import { contractCopy, legalVersion } from './terms.js';
import { verificationMail } from './resend.js';
import { directoryReviews, invalidate } from './verification.js';
import { rut } from './domain.js';
import { branches } from './branches.js';
import type { EventType } from './billing-webhook.js';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import {
  TERMS_VERSION,
  isActiveListing,
  businessInput,
  businessLocation,
  businessLink,
  MAKES,
  CONDITIONS,
  SUGGESTIONS,
  AutoError,
  text,
  id,
  vehicle,
  partInput,
  optionalVin,
  quoteInput,
  responseInput,
  summarize,
  requireFields,
  problem,
  phone,
  email,
  hash,
  effectiveAvailability,
  normalize,
} from './domain.js';
import { entitlementPlans, SELLER_PLANS, subscriptionSalesEnabled, branchManagementEnabled as defaultBranchManagement, isFounder, founderSql, storePlanSql, anyActiveOfferSql } from './seller-plans.js';
import {
  MercadoPagoBilling,
  currentSellerPlan,
  storeSellerPlan,
  needsSettlement,
  publicSubscription,
  type Subscription,
  type CardInput,
  type PaidPlan,
} from './billing.js';

export interface Actor {
  uid: string;
  email: string;
  verified: boolean;
  admin: boolean;
  profile: any;
  secondFactor?: string;
}
export type Connection = Pick<pg.PoolClient, 'query'>;
type CatalogEntry = {
  id: string;
  kind: 'make' | 'model' | 'part';
  name: string;
  make?: string;
};
// Legacy contact submissions also have no reporter. Authenticated reports
// can carry a user-provided resource and must stay out of the support inbox.
const supportFilter = "reporter_id IS NULL AND coalesce(data->>'resource','')='Soporte'";

export class AutoService {
  constructor(
    public pool: pg.Pool,
    public billing?: MercadoPagoBilling,
    readonly salesEnabled = subscriptionSalesEnabled,
    readonly branchManagementEnabled = defaultBranchManagement,
  ) {}
  async tx<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const result = await fn(c);
      await c.query('COMMIT');
      return result;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
  async one(sql: string, args: any[] = [], c: Connection = this.pool) {
    return (await c.query(sql, args)).rows[0];
  }
  async audit(
    actor: Actor,
    action: string,
    resource: string,
    reason = '',
    c: Connection = this.pool,
  ) {
    await c.query(
      'INSERT INTO findi.auto_audit(actor_id,action,resource,reason) VALUES($1,$2,$3,$4)',
      [actor.uid, action, resource, text(reason, 600)],
    );
  }
  async notice(
    c: Connection,
    key: string,
    to: string,
    subject: string,
    payload: any,
  ) {
    await c.query(
      'INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES($1,$2,$3,$4) ON CONFLICT(event_key) DO NOTHING',
      [key, to, subject, payload],
    );
  }
  async register(a: Actor, body: any) {
    requireFields(
      body.accepted === true,
      'Acepta los términos y privacidad vigentes.',
    );
    await this.pool.query(
      `INSERT INTO findi.users(id,role,name,email,account_status,auto_terms_version,auto_terms_at) VALUES($1,'comprador',$2,$3,'activo',$4,now()) ON CONFLICT(id) DO UPDATE SET name=CASE WHEN $2<>'' THEN $2 ELSE findi.users.name END,auto_terms_version=$4,auto_terms_at=now(),updated_at=now()`,
      [a.uid, text(body.name, 100), a.email, TERMS_VERSION],
    );
    if (body.legalVersion === legalVersion)
      await this.audit(a, 'accept_terms_privacy', a.uid, legalVersion);
    return this.account(a);
  }
  async account(a: Actor) {
    if (a.verified) await this.activateRegisteredStore(a);
    const profile = await this.one(
      'SELECT id,role,name,account_status,processing_blocked,auto_terms_version,api_extra FROM findi.users WHERE id=$1',
      [a.uid],
    );
    const store = await this.one(
      "SELECT id,business_name,business_type,auto_status,auto_registration_method,auto_verified_at,coalesce(auto_private->'planWelcomePending'='true'::jsonb,false) AS pending,coalesce(auto_private->'founderWelcomePending'='true'::jsonb,false) AS founder_pending FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera','otros')",
      [a.uid],
    );
    const pending = store?.pending;
    const founderPending = store?.founder_pending;
    if (store) { delete store.pending; delete store.founder_pending; }
    return {
      showFounderWelcome: !!(a.verified && founderPending && store.auto_status === 'activo'),
      showPlanWelcome: this.salesEnabled && !!(a.verified && pending && store.auto_status === 'activo'),
      uid: a.uid,
      email: a.email,
      verified: a.verified,
      admin: a.admin,
      demo: profile?.api_extra?.demo === true,
      name: profile?.name || '',
      accepted: profile?.auto_terms_version === TERMS_VERSION,
      status: profile?.processing_blocked ? 'restringida' : profile?.account_status || 'nuevo',
      contexts:
        a.verified &&
        profile?.account_status === 'activo' &&
        !profile.processing_blocked
          ? await branches(this, a, 'contexts')
          : [],
      avatar:(await this.one("SELECT encode(thumb,'base64') AS preview FROM findi.store_images WHERE owner_id=$1 AND kind='avatar'",[a.uid]))?.preview,
      store: store || null,
    };
  }
  async acknowledgePlans(a: Actor) {
    if (!a.verified)
      problem('EMAIL_UNVERIFIED', 'Verifica tu correo para continuar.', 403);
    await this.pool.query(
      `UPDATE findi.stores SET auto_private=auto_private-'planWelcomePending'
       WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera','otros')
       AND auto_status='activo' AND auto_private ? 'planWelcomePending'`,
      [a.uid],
    );
    return { acknowledged: true };
  }
  async acknowledgeFounder(a: Actor) {
    if (!a.verified) problem('EMAIL_UNVERIFIED','Verifica tu correo para continuar.',403);
    await this.pool.query(`UPDATE findi.stores SET auto_private=auto_private-'founderWelcomePending'
      WHERE owner_id=$1 AND jsonb_typeof(auto_private->'founderAt')='string'`,[a.uid]);
    return { acknowledged: true };
  }
  async activateRegisteredStore(a: Actor) {
    if (!a.verified) return;
    await this.tx(async (c) => {
      await c.query(
        `UPDATE findi.stores SET auto_email_verified_at=now()
         WHERE owner_id=$1 AND auto_email_verified_at IS NULL
           AND auto_status IN ('activo','pausado') AND business_type<>'ferreteria'`,
        [a.uid],
      );
      const updated = await c.query(
        `UPDATE findi.stores s SET auto_status='activo',auto_email_verified_at=now(),auto_private=auto_private || jsonb_build_object('planWelcomePending',$3::boolean),auto_revision=auto_revision+1 WHERE s.owner_id=$1 AND s.auto_registration_method='self_service' AND s.auto_status='pendiente_activacion' AND EXISTS(SELECT 1 FROM findi.users u WHERE u.id=s.owner_id AND u.account_status='activo' AND NOT u.processing_blocked AND u.auto_terms_version=$2) RETURNING s.id`,
        [a.uid, TERMS_VERSION, this.salesEnabled],
      );
      for (const row of updated.rows)
        await this.audit(
          a,
          'verify_store_email',
          row.id,
          'Correo verificado por Firebase Auth',
          c,
        );
    });
  }
  async validateTerritory(
    commune: string,
    region: unknown,
    c: Connection = this.pool,
  ) {
    const match = await this.one(
      'SELECT region FROM findi.auto_territories WHERE commune=$1',
      [commune],
      c,
    );
    // Older clients only send the commune. Every commune has a unique name.
    requireFields(
      match && (region === undefined || match.region === region),
      'Selecciona una comuna de la región indicada.',
    );
    return match.region as string;
  }
  async registerBusiness(a: Actor, input: any) {
    const data = businessInput(input),
      fingerprint = hash(JSON.stringify(data));
    const result = await this.tx(async (c) => {
      const user = await this.one(
        'SELECT * FROM findi.users WHERE id=$1 FOR UPDATE',
        [a.uid],
        c,
      );
      if (!user || user.account_status !== 'activo' || user.processing_blocked)
        problem('ACCOUNT_BLOCKED', 'La cuenta no está habilitada.', 403);
      requireFields(
        user.auto_terms_version === TERMS_VERSION,
        'Acepta los términos de la cuenta.',
      );
      const existing = await this.one(
        "SELECT * FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera','otros') FOR UPDATE",
        [a.uid],
        c,
      );
      await this.validateTerritory(data.commune, input.region, c);
      const upgradingLegacy =
        existing?.auto_registration_method === 'legacy' &&
        existing.auto_status === 'pendiente_activacion' &&
        !existing.auto_verified_at;
      if (existing && !upgradingLegacy) {
        if (
          existing.auto_registration_method === 'self_service' &&
          existing.auto_private.registrationHash === fingerprint
        )
          return { storeId: existing.id, status: existing.auto_status };
        problem(
          'OWNER_HAS_STORE',
          'Tu cuenta ya tiene un negocio. Adminístralo desde Mi negocio.',
          409,
        );
      }
      const duplicate = await this.one(
        "SELECT id FROM findi.stores WHERE auto_responsible_rut=$1 AND business_type IN ('desarmaduria','repuestera','otros')",
        [data.responsibleRut],
        c,
      );
      if (duplicate && duplicate.id !== existing?.id)
        problem(
          'RESPONSIBLE_EXISTS',
          'Este RUT ya está asociado a un negocio. Ingresa a su cuenta o contacta a soporte.',
          409,
        );
      const storeId = existing?.id || randomUUID(),
        status = a.verified ? 'activo' : 'pendiente_activacion';
      const profile = {
        address: data.publicAddress ? data.address : '',
        location: data.publicAddress ? data.location : null,
        link: data.link,
        whatsapp: data.whatsapp,
      };
      await c.query(
        `INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,city,public_phone,auto_status,auto_agreement_version,auto_profile,auto_private,auto_responsible_name,auto_responsible_rut,auto_email_verified_at,auto_registration_method) VALUES($1,$2,$3,$4,$5,$14,$6,$7,$8,$9,$10,$11,$12,CASE WHEN $13 THEN now() ELSE NULL END,'self_service') ON CONFLICT(id) DO UPDATE SET business_name=EXCLUDED.business_name,business_type=EXCLUDED.business_type,commune=EXCLUDED.commune,city=EXCLUDED.city,public_phone=EXCLUDED.public_phone,auto_status=EXCLUDED.auto_status,auto_agreement_version=EXCLUDED.auto_agreement_version,auto_profile=EXCLUDED.auto_profile,auto_private=findi.stores.auto_private || EXCLUDED.auto_private,auto_responsible_name=EXCLUDED.auto_responsible_name,auto_responsible_rut=EXCLUDED.auto_responsible_rut,auto_email_verified_at=EXCLUDED.auto_email_verified_at,auto_registration_method='self_service',auto_revision=findi.stores.auto_revision+1`,
        [
          storeId,
          a.uid,
          data.name,
          data.type,
          data.commune,
          data.phone,
          status,
          TERMS_VERSION,
          profile,
          {
            address: data.address,
            location: data.location,
            registrationHash: fingerprint,
            planWelcomePending: this.salesEnabled,
            businessTermsVersion: legalVersion,
            businessTermsAcceptedAt: new Date().toISOString(),
          },
          data.responsibleName,
          data.responsibleRut,
          a.verified,
          data.city,
        ],
      );
      await this.audit(
        a,
        'register_business',
        storeId,
        'Registro directo del responsable',
        c,
      );
      return { storeId, status };
    });
    await this.activateRegisteredStore(a);
    return result;
  }
  // Approval and review are written with the same transaction timestamp.
  // A legacy timestamp alone does not prove a manual review.
  approved(alias = 's') {
    return `(${alias}.auto_verified_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM findi.store_reviews proof
      WHERE proof.store_id=${alias}.id AND proof.status='verificado'
        AND proof.reviewed_at=${alias}.auto_verified_at
        AND proof.reviewed_by IS NOT NULL AND proof.used_at IS NOT NULL
        AND proof.method=${alias}.auto_profile->>'verificationMethod'
    ))`;
  }
  eligible(alias = 's') {
    return `${alias}.business_type IN ('desarmaduria','repuestera','otros') AND ${alias}.auto_status='activo' AND (${alias}.auto_email_verified_at IS NOT NULL OR ${this.approved(alias)}) AND ${alias}.auto_agreement_version='${TERMS_VERSION}' AND EXISTS(SELECT 1 FROM findi.users u WHERE u.id=${alias}.owner_id AND u.account_status='activo' AND NOT u.processing_blocked)`;
  }
  private ratingSummary = `(SELECT json_build_object('total',count(*)::int,'average',round(avg(cr.stars),1))
    FROM findi.customer_reviews cr WHERE cr.store_id=s.id AND cr.state='publicada') AS rating`;
  publicStore(s: any, owner = false) {
    const showGallery = owner || s.approved === true;
    return {
      id: s.id,
      rating: s.rating,
      name: s.business_name,
      logo: showGallery ? s.auto_profile?.gallery?.find((item:any)=>item.kind==='logo')?.url : undefined,
      demo: s.auto_profile?.demo === true,
      type: s.business_type,
      region: s.region,
      commune: s.commune,
      city: s.city || s.commune,
      phone: s.public_phone,
      verified: s.approved === true,
      founder: s.founder === true || isFounder(s.auto_private),
      verifiedAt: s.approved ? s.auto_verified_at : null,
      emailVerified: !!(s.auto_email_verified_at || s.approved),
      profile: Object.fromEntries(
        Object.entries(s.auto_profile || {}).filter(
          ([key]) => key !== 'brands' && (key !== 'gallery' || showGallery) && (key !== 'verificationMethod' || s.approved),
        ),
      ),
      revision: s.auto_revision,
    };
  }
  async stores(query: any = {}) {
    const rows = (
      await this.pool.query(
        `SELECT s.*,${this.approved()} AS approved,${this.ratingSummary} FROM findi.stores s WHERE ${this.eligible()} ORDER BY approved DESC,business_name,id${query.home==='1'?' LIMIT 4':''}`,
      )
    ).rows;
    return rows
      .map((s) => this.publicStore(s))
      .filter(
        (s) =>
          !query.q ||
          normalize([s.name, s.commune, s.city, s.region].join(' ')).includes(
            normalize(query.q),
          ),
      )
      .map((s) => ({ ...s, specialtyMatch: true }));
  }

  async mediaFor(type: string, target: string, c: Connection = this.pool) {
    return (
      await c.query(
        'SELECT id,url,thumbnail_url FROM findi.auto_media WHERE target_type=$1 AND target_id=$2 AND NOT private ORDER BY created_at,id',
        [type, target],
      )
    ).rows;
  }
  async vehicleOptions(c: Connection = this.pool) {
    return (
      await c.query(
        'SELECT make,model FROM findi.auto_vehicle_models WHERE chile_source IS NOT NULL ORDER BY make,model',
      )
    ).rows;
  }
  async vehicleModelAliases(make: string, model: string): Promise<string[]> {
    if (!text(make, 80)) return [normalize(model)];
    const rows = (
      await this.pool.query(
        `SELECT model,chile_aliases FROM findi.auto_vehicle_models
       WHERE chile_source IS NOT NULL AND make_key=findi.auto_normalize($1)
       AND (model_key=findi.auto_normalize($2) OR findi.auto_normalize($2)=ANY(chile_aliases))`,
        [text(make, 80), text(model, 80)],
      )
    ).rows;
    return [
      ...new Set<string>([
        normalize(model),
        ...rows.flatMap((r) => [normalize(r.model), ...r.chile_aliases]),
      ]),
    ];
  }
  async rememberVehicle(car: any, c: Connection) {
    if (!car.make || !car.model) return car;
    const make =
      MAKES.find((m) => normalize(m) === normalize(car.make)) || car.make;
    const existing = await this.one(
      'SELECT make,model FROM findi.auto_vehicle_models WHERE make_key=findi.auto_normalize($1) ORDER BY model LIMIT 1',
      [make],
      c,
    );
    await c.query(
      'INSERT INTO findi.auto_vehicle_models(make,model) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [existing?.make || make, car.model],
    );
    return {
      ...car,
      ...(await this.one(
        'SELECT make,model FROM findi.auto_vehicle_models WHERE make_key=findi.auto_normalize($1) AND model_key=findi.auto_normalize($2)',
        [make, car.model],
        c,
      )),
    };
  }
  async publicPart(p: any, c: Connection = this.pool) {
    return {
      sourceType: 'trovio',
      id: p.id,
      name: p.name,
      system: p.system,
      partNumber: p.part_number,
      price: p.locations?.length ? p.locations[0].price : p.price,
      offers: p.locations ?? [],
      fromPrice: !!p.locations?.some(
        (o: any) => o.price !== p.locations[0].price,
      ),
      stock: p.locations?.length
        ? p.locations.reduce((n: number, o: any) => n + o.stock, 0)
        : p.stock,
      condition: p.condition,
      state: p.state,
      availability: p.locations?.length
        ? 'disponible'
        : effectiveAvailability(p),
      confirmedAt: p.confirmed_at,
      details: {
        description: p.details.description || p.description,
        usage: p.condition === 'nuevo' ? 'Nueva' : p.details.usage || '',
        vin: p.details.vin,
      },
      vehicle: {
        make: p.vehicle_make,
        model: p.vehicle_model,
        year: p.vehicle_year,
      },
      donor: p.donor_id
        ? {
            id: p.donor_id,
            make: p.make,
            model: p.model,
            year: p.year,
            engine: p.engine,
          }
        : null,
      store: this.publicStore(
        p.locations?.length
          ? {
              ...p,
              region: p.locations[0].region,
              commune: p.locations[0].commune,
              city: p.locations[0].city,
              public_phone:
                p.locations.length === 1 ? p.locations[0].phone : null,
              auto_profile: {
                ...p.auto_profile,
                address: p.locations[0].address,
                location: p.locations[0].location ?? null,
                whatsapp: p.locations.length === 1 && !!p.locations[0].whatsapp,
              },
            }
          : p,
      ),
      featured: !!p.promoted,
      media: (p.public_media || (await this.mediaFor('pieza', p.id, c))).slice(
        0,
        p.photo_limit === null ? undefined : p.photo_limit ?? 1,
      ),
      donorPhoto: !p.public_media?.length && !p.photo?.url ? p.donor_photo ?? null : null,
      legacyPhoto:
        p.photo && !p.public_media?.length
          ? { url: p.photo.url, thumbnail_url: p.photo.thumbnailUrl }
          : null,
    };
  }
  // Only a published donor within the store's independent entitlement can expose linked parts.
  // Stable id order preserves data and avoids hidden cars changing on edit after a downgrade.
  publicDonorCondition() {
    const limits = entitlementPlans.filter(p => p.donorLimit !== null)
      .map(p => `WHEN '${p.id}' THEN ${p.donorLimit}`).join(' ');
    const limit = `CASE (${storePlanSql}) ${limits} ELSE NULL END`;
    return `d.state='publicado' AND ((${limit}) IS NULL
      OR (SELECT count(*) FROM findi.auto_donors visible WHERE visible.store_id=d.store_id AND visible.state='publicado' AND visible.id<=d.id) <= (${limit}))`;
  }
  async activeLooseCount(storeId: string, c: Connection) {
    return (await this.one(`SELECT count(*)::int AS n FROM findi.auto_parts p
      WHERE p.store_id=$1 AND p.donor_id IS NULL AND ${anyActiveOfferSql('p')}`, [storeId], c)).n;
  }
  async enforceSharedQuota(storeId: string, before: number, c: Connection, limit: number) {
    const after = await this.activeLooseCount(storeId, c);
    if (after > limit && after > before)
      problem('ACTIVE_LISTING_LIMIT', `Tu plan permite hasta ${limit} piezas sueltas activas en todas tus sedes.`, 409);
  }
  partSelect(idsOnly = false, filter = 'true', projection?: string) {
    const benefits = entitlementPlans
      .map(
        (plan) =>
          `('${plan.id}',${plan.photoLimit},${plan.featuredLimit},${plan.homepage},${plan.activeLimit})`,
      )
      .join(',');
    const offers = `FROM (SELECT br.id,br.name,br.region,br.commune,br.city,
           CASE WHEN br.slug='principal' THEN coalesce(s.auto_profile->>'address','') ELSE br.address END AS address,
           CASE WHEN br.slug='principal' THEN s.auto_profile->'location' END AS location,
           CASE WHEN br.slug='principal' THEN s.public_phone ELSE br.phone END AS phone,br.hours,
           CASE WHEN br.slug='principal' THEN CASE WHEN s.auto_profile->>'whatsapp'='true' THEN s.public_phone END
                WHEN br.whatsapp_enabled THEN br.whatsapp END AS whatsapp,o.stock,
           CASE o.price_mode WHEN 'inherit' THEN p.price WHEN 'fixed' THEN o.price_override_clp END AS price
           FROM findi.auto_part_offers o JOIN findi.auto_branches br ON br.id=o.branch_id
           WHERE o.part_id=p.id AND o.store_id=p.store_id AND o.state='publicado' AND o.stock>0
           AND br.status='active' AND NOT br.suspended AND (br.is_primary OR b.plan_id IN ('business','fundador','crecimiento','profesional'))
        ) x WHERE ${filter}`;
    const fields =
      projection ??
      (idsOnly
        ? 'p.id,p.name,p.donor_id'
        : `p.*, (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.price NULLS LAST,x.id) ${offers}) AS locations, b.photo_limit, b.homepage,
      ${this.ratingSummary},
      (p.featured_at IS NOT NULL AND (b.plan_id IN ('business','fundador') OR rank.feature_order<=b.feature_limit)) AS promoted,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'url',m.url,'thumbnail_url',m.thumbnail_url) ORDER BY m.created_at,m.id),'[]'::jsonb) FROM findi.auto_media m WHERE m.target_type='pieza' AND m.target_id=p.id AND NOT m.private) AS public_media,
      (SELECT jsonb_build_object('id',m.id,'url',m.url,'thumbnail_url',m.thumbnail_url)
        FROM findi.auto_media m WHERE m.store_id=p.store_id AND m.target_type='auto'
        AND m.target_id=d.id AND NOT m.private ORDER BY m.created_at,m.id LIMIT 1) AS donor_photo,d.make,d.model,d.year,d.engine,s.id AS business_id,s.business_name,s.business_type,s.region,s.commune,s.city,s.public_phone,s.auto_profile,s.auto_revision,s.auto_verified_at,s.auto_email_verified_at,(${founderSql}) AS founder,${this.approved()} AS approved`);
    return `SELECT ${fields} FROM findi.auto_parts p
      LEFT JOIN findi.auto_donors d ON d.id=p.donor_id AND d.store_id=p.store_id
      JOIN findi.stores s ON s.id=p.store_id
      JOIN (VALUES ${benefits}) AS b(plan_id,photo_limit,feature_limit,homepage,active_limit)
        ON b.plan_id=${storePlanSql}
      JOIN LATERAL (
        SELECT max(1) AS locations,min(x.price) AS price
        ${offers}
      ) loc ON true
      LEFT JOIN (
        SELECT p.id, row_number() OVER (PARTITION BY store_id ORDER BY featured_at DESC NULLS LAST,confirmed_at DESC,p.id) AS feature_order,
          row_number() OVER (PARTITION BY store_id, (donor_id IS NULL) ORDER BY confirmed_at DESC,p.id) AS recent_order,
          row_number() OVER (PARTITION BY store_id, (donor_id IS NULL) ORDER BY featured_at DESC NULLS LAST,confirmed_at DESC,p.id) AS loose_feature_order
        FROM findi.auto_parts p JOIN findi.stores s ON s.id=p.store_id WHERE CASE WHEN (${storePlanSql}) IN ('business','fundador','crecimiento','profesional') THEN ${anyActiveOfferSql('p')} ELSE p.state='publicado' AND p.stock>0 AND p.availability='disponible' END
      ) rank ON rank.id=p.id
      WHERE ${this.eligible()} AND NOT p.globally_blocked AND (loc.locations IS NOT NULL OR (p.state='publicado' AND p.stock=0 AND EXISTS(SELECT FROM findi.auto_branches main WHERE main.store_id=p.store_id AND main.is_primary AND NOT main.suspended))) AND (p.donor_id IS NULL OR (${this.publicDonorCondition()})) AND (p.donor_id IS NOT NULL OR rank.feature_order IS NULL OR
        (b.active_limit IS NULL OR CASE WHEN b.feature_limit IS NULL OR b.feature_limit>0 THEN rank.loose_feature_order ELSE rank.recent_order END<=b.active_limit))`;
  }
  async catalog(q: any = {}, measure?: { exclude: string }) {
    const pageSize = [10,12,20,24,48,50,96,100].includes(Number(q.pageSize)) ? Number(q.pageSize) : 24;
    const page = Math.max(1, Math.min(Math.ceil(264000 / pageSize), Number(q.page) || 1));
    requireFields(Number.isInteger(page), 'Revisa la página.');
    const modelAliases = q.model
      ? await this.vehicleModelAliases(q.make, q.model)
      : [];
    const params: any[] = [];
    let sql = '';
    const filters: string[] = [];
    const local = (expr: string, val: any) => {
      params.push(val);
      filters.push(expr + '$' + params.length);
    };
    let externalConditions = '';
    const add = (condition: string, val: any, external = condition) => {
      params.push(val);
      externalConditions += ' AND ' + external.replaceAll('?', `$${params.length}`);
      sql += ' AND ' + condition.replaceAll('?', `$${params.length}`);
    };
    if (q.storeId) add('p.store_id=?', text(q.storeId, 160));
    if (q.donorId) add('p.donor_id=?::uuid', id(q.donorId));
    if (q.condition) {
      requireFields(q.condition==='sin_informar' || CONDITIONS.includes(q.condition), 'Revisa la condición.');
      add('p.condition=?', q.condition);
    }
    if (q.region) local('x.region=', text(q.region, 100));
    if (q.city) local('findi.auto_normalize(x.city)=', normalize(q.city));
    if (q.commune) {
      await this.validateTerritory(text(q.commune, 80), q.region || undefined);
      local('x.commune=', q.commune);
    }
    const normalizeSql = (v: string) => `findi.auto_normalize(${v})`;
    const combined = normalizeSql(
      "concat_ws(' ',p.name,p.part_number,p.details->>'description',p.vehicle_make,p.vehicle_model,p.vehicle_year,d.engine)",
    );
    if(q.category){
      const categories=new Map([
        ['Motor','motor|piston|culata|biela|cigueñal|ciguenal|valvula|filtro|bomba de agua|radiador'],
        ['Iluminación','foco|farol|optico|luz|luces|ampolleta|neblinero|intermitente'],
        ['Frenos','freno|pastilla|caliper|balata|servofreno'],
        ['Suspensión','amortiguador|suspension|bandeja|rotula|espiral|bieleta|resorte'],
        ['Carrocería','puerta|capo|parachoque|espejo|tapabarro|carroceria|portalon|maletero'],
        ['Transmisión','embrague|transmision|caja de cambio|diferencial|homocinetica|semieje'],
        ['Electricidad','alternador|bateria|bujia|arranque|motor de partida|fusible|bobina|sensor'],
        ['Accesorios','accesorio|alfombra|portaequipaje|radio|parlante|limpiaparabrisa']
      ]);
      const pattern=categories.get(q.category);
      requireFields(pattern,'Categoría inválida.');
      add('findi.auto_normalize(p.name) ~ ?',pattern);
    }
    const terms = normalize(q.q)
      .replace(/farol/g, 'foco')
      .split(' ')
      .filter(Boolean)
      .slice(0, 12);
    for (const term of terms)
      add(
        `(strpos(replace(${combined},'farol','foco'),?)>0 OR lower(regexp_replace(p.part_number,'[^a-zA-Z0-9]','','g'))=nullif(regexp_replace(?::text,'[^a-z0-9]','','g'),'') )`,
        term,
        `(p.search_text LIKE '%' || replace(replace(replace(?::text,'!','!!'),'%','!%'),'_','!_') || '%' ESCAPE '!' OR strpos(findi.auto_normalize(p.details->>'partBrand'),?)>0 OR lower(regexp_replace(p.part_number,'[^a-zA-Z0-9]','','g'))=nullif(regexp_replace(?::text,'[^a-z0-9]','','g'),'') )`,
      );
    if (q.make) add(`${normalizeSql('p.vehicle_make')}=?`, normalize(q.make), 'findi.catalog_keys(p.vehicle_make) && findi.catalog_keys(?::text)');
    if (q.model) {
      const makeParam = '$' + params.length;
      const models = "findi.catalog_keys(array_to_string(?::text[],','))";
      const paired = q.make
        ? ` AND (p.details->'modelsByMake' IS NULL OR findi.catalog_keys(p.details->'modelsByMake'->>(${makeParam}::text)) && ${models})`
        : '';
      add(`${normalizeSql('p.vehicle_model')}=ANY(?::text[])`, modelAliases,
        `findi.catalog_keys(p.vehicle_model) && ${models}${paired}`);
    }
    if (q.year) {
      const year = Number(q.year);
      requireFields(
        Number.isInteger(year) &&
          year >= 1886 &&
          year <= new Date().getFullYear() + 1,
        'Revisa el año.',
      );
      add('p.vehicle_year=?', year, "(p.vehicle_year=? OR (p.details->'years') @> jsonb_build_array(?::int))");
    }
    for (const key of ['minPrice', 'maxPrice'])
      if (q[key] !== undefined && q[key] !== '') {
        const price = Number(q[key]);
        requireFields(
          Number.isSafeInteger(price) && price >= 0 && price <= 2000000000,
          'Revisa el rango de precios.',
        );
        local(`x.price${key === 'minPrice' ? '>=' : '<='}`, price);
      }
    requireFields(
      !q.minPrice || !q.maxPrice || Number(q.minPrice) <= Number(q.maxPrice),
      'El precio mínimo no puede superar al máximo.',
    );
    const showcase = q.showcase === '1';
    if (showcase)
      sql += " AND b.homepage AND p.featured_at IS NOT NULL AND (b.plan_id IN ('business','fundador') OR rank.feature_order<=b.feature_limit)";
    const externalOnly = q.source === 'external';
    const includeExternal = !showcase && q.source !== 'trovio' && !q.donorId && !q.storeId;
    const conditions = ' AND loc.locations IS NOT NULL' + sql + (externalOnly ? ' AND false' : '');
    const filter = filters.join(' AND ') || 'true';
    // Use the same search predicates for external products, without claiming branch stock.
    const geographic = filters.filter(f=>!f.includes('x.price')).join(' AND ');
    const priceFilter = filters.filter(f=>f.includes('x.price')).join(' AND ').replaceAll('x.price',publicPrice);
    const externalQuery = (projection:string) => includeExternal
      ? ` UNION ALL SELECT ${projection} FROM findi.external_parts p
        JOIN findi.external_stores s ON s.id=p.store_id
        CROSS JOIN (SELECT NULL::text engine) d
        WHERE s.active AND ${eligible} ${externalConditions}
        AND (${priceFilter || 'true'})
        ${geographic ? `AND EXISTS(SELECT 1 FROM jsonb_to_recordset(s.locations) x(region text,city text,commune text) WHERE ${geographic})` : ''}` : '';

    sql = this.partSelect(false, filter) + conditions;
    let selected: string[] = [];
    const offset = showcase ? 0 : (page - 1) * pageSize;
    let sponsored = new Set<string>();
    let total = 0;
    const ranked =
      showcase || !['price','price_desc','recent'].includes(q.sort);
    const now = Date.now();
    const stamp = Number(String(q.rotation ?? '').split('-')[0]);
    const rotation =
      /^\d{13}-[a-f0-9-]{1,40}$/.test(q.rotation) &&
      stamp <= now &&
      stamp > now - 86400000
        ? String(q.rotation)
        : q.rotation
          ? now + '-' + randomUUID()
          : String(Math.floor(now / 3600000) * 3600000) + '-0';
    if (!ranked) {
      const prices = this.partSelect(false,filter,'p.id,loc.price,p.listed_at AS listed') + conditions + externalQuery(`p.id,${publicPrice},p.listed_at`);
      const order = q.sort==='recent' ? 'listed DESC' : q.sort==='price' ? 'price ASC' : 'price DESC';
      const ordered = await this.pool.query(`SELECT id,count(*) OVER() AS matches FROM (${prices}) prices ORDER BY ${order} NULLS LAST,id LIMIT ${pageSize} OFFSET ${offset}`,params);
      total = Number(ordered.rows[0]?.matches ?? 0);
      selected = ordered.rows.map(r=>r.id);
    }
    else {
      const baseCount = params.length;
      const bind = (value: unknown) => {
        params.push(value);
        return '$' + params.length;
      };
      const code = normalize(q.q).replace(/[^a-z0-9]/g, '');
      const exact = code
        ? `lower(regexp_replace(p.part_number,'[^a-zA-Z0-9]','','g'))=${bind(code)}`
        : 'false';
      const fields = normalizeSql(
        "concat_ws(' ',p.name,p.part_number,p.vehicle_make,p.vehicle_model,p.vehicle_year,d.engine)",
      );
      const direct =
        terms
          .map(
            (term) =>
              `strpos(replace(${fields},'farol','foco'),${bind(term)})>0`,
          )
          .join(' AND ') || 'true';
      const seed = bind(rotation);
      const visible =
        this.partSelect(
          false,
          filter,
          `p.id,p.store_id,b.plan_id plan,
        (CASE WHEN ${this.approved()} THEN 0 ELSE 3 END + CASE WHEN ${exact} THEN 0 WHEN ${direct} THEN 1 ELSE 2 END) tier,
        (p.featured_at IS NOT NULL AND (b.plan_id IN ('business','fundador') OR rank.feature_order<=b.feature_limit)) promoted`,
        ) + conditions + externalQuery(`p.id,p.store_id::text,'external' AS plan,
            CASE WHEN ${exact} THEN 3 WHEN ${direct} THEN 4 ELSE 5 END AS tier,false AS promoted`);
      const day = bind(new Date(Number(rotation.split('-')[0])));
      const limit = offset + pageSize;
      // Only transfer narrow candidates. Load offers and photos for the final page.
      const candidates = await this.pool.query(
        `WITH visible AS (${visible}), ordered AS (
        SELECT *,count(*) OVER() AS matches,row_number() OVER(PARTITION BY store_id,tier ORDER BY promoted DESC,md5(id::text||${seed}::text),id) AS n FROM visible
      ), exposure AS (
        SELECT store_id,sum(appearances)::int seen,sum(sponsored)::int ads FROM findi.auto_branch_daily
        WHERE appearances>0 AND day >= (${day}::timestamptz AT TIME ZONE 'America/Santiago')::date-7
        AND day < (${day}::timestamptz AT TIME ZONE 'America/Santiago')::date GROUP BY store_id
      ) SELECT id,store_id,tier,plan,promoted,matches,coalesce(seen,0) seen,coalesce(ads,0) ads
        FROM ordered LEFT JOIN exposure USING(store_id) WHERE n<=${bind(limit)} ORDER BY store_id,tier,n`,
        params,
      );
      const result = rankSearch(candidates.rows, rotation, limit);
      total = Number(candidates.rows[0]?.matches ?? 0);
      sponsored = result.sponsored;
      params.length = baseCount;
      selected = result.ids.slice(offset,limit);
    }
    if (q.showcase === '1') {
      const rows = (await this.pool.query(sql + ' LIMIT 4', params)).rows;
      return {
        items: await Promise.all(
          rows.map((p) =>
            this.publicPart({ ...p, id: p.id }).then((x) => ({
              ...x,
              sponsored: true,
              store: { ...x.store, id: p.business_id },
            })),
          ),
        ),
        page: 1,
        donors: [],
        hasMore: false,
      };
    }
    params.push(selected);
    const rows = (await this.pool.query(sql + ` AND p.id=ANY($${params.length}::uuid[])`, params)).rows;
    const byId = new Map<string,any>();
    for(const p of rows) {
      const item=await this.publicPart(p);
      byId.set(p.id,{...item,store:{...item.store,id:p.business_id},
        sponsored:!!p.promoted && sponsored.has(p.id),
        match:q.year||q.make||q.model?'referencia':null});
    }
    if(includeExternal && rows.length<selected.length){
      const offers=await this.pool.query('SELECT p.*,s.photos_enabled,s.locations,s.name shop'+ageFields+externalFrom+' AND p.id=ANY($1::uuid[])',[selected]);
      for(const p of offers.rows) byId.set(p.id,externalPart(p));
    }
    const parts = selected.map(key=>byId.get(key)).filter(Boolean);
    // Only attach cars from offers that survived every filter on this page.
    const linked = [...new Set<string>(parts.flatMap(p => p.donor ? [p.donor.id] : []))];
    const { donors, carTotal } = q.donorId || externalOnly
      ? { donors: [], carTotal: 0 }
      : await this.donorPage(q, modelAliases, linked, offset, pageSize);
    if (measure && parts.length) {
      const records = parts
        .map((p, i) => ({
          id: p.id,
          pos: offset + i + 1,
          ad: Number(p.sponsored),
        }))
        .filter((_, i) => parts[i].sourceType==='trovio' && parts[i].store.id !== measure.exclude);
      if (records.length)
        await this.pool
          .query(
            `INSERT INTO findi.auto_branch_daily AS d(day,store_id,part_id,views,calls,whatsapp,appearances,position_sum,sponsored)
        SELECT (now() AT TIME ZONE 'America/Santiago')::date,p.store_id,p.id,0,0,0,1,r.pos,r.ad
        FROM jsonb_to_recordset($1::jsonb) AS r(id uuid,pos int,ad int) JOIN findi.auto_parts p ON p.id=r.id ORDER BY p.id
        ON CONFLICT(store_id,branch_id,day,part_id) DO UPDATE SET appearances=d.appearances+1,
        position_sum=d.position_sum+excluded.position_sum,sponsored=d.sponsored+excluded.sponsored`,
            [JSON.stringify(records)],
          )
          .catch(() => console.warn('SEARCH_METRICS_UNAVAILABLE'));
    }
    return {
      items: parts,
      total, pageSize,
      totalPages: Math.ceil(Math.max(total, carTotal) / pageSize),
      hasMore: Math.max(total, carTotal) > offset + pageSize,
      page,
      donors,
      rotation,
    };
  }
  async donors(q: any = {}) {
    const aliases = q.model ? await this.vehicleModelAliases(q.make, q.model) : [];
    return (await this.donorPage(q, aliases, [], 0)).donors;
  }
  private async donorPage(q: any, aliases: string[], linked: string[], offset: number, pageSize = 24) {
    // A price or condition belongs to a part, never to the whole car.
    const onlyLinked = !!q.condition || [q.minPrice, q.maxPrice].some(v => v != null && v !== '');
    if (onlyLinked && !linked.length) return { donors: [], carTotal: 0 };
    const params: unknown[] = [linked, offset];
    const conditions = [onlyLinked ? 'false' : 'true'];
    const add = (condition: string, value: unknown) => {
      conditions.push(condition.replace('?', '$' + params.push(value)));
    };
    if (q.storeId) add('d.store_id=?', text(q.storeId, 160));
    if (q.donorId) add('d.id=?::uuid', id(q.donorId));
    if (q.region) add('s.region=?', text(q.region, 100));
    if (q.city) add('findi.auto_normalize(s.city)=?', normalize(q.city));
    if (q.commune) add('s.commune=?', q.commune);
    if (q.make) add('findi.auto_normalize(d.make)=?', normalize(q.make));
    if (q.model) add('findi.auto_normalize(d.model)=ANY(?::text[])', aliases);
    if (q.year) add('d.year=?', Number(q.year));
    for (const term of normalize(q.q).split(' ').filter(Boolean).slice(0, 12))
      add("strpos(findi.auto_normalize(concat_ws(' ',d.make,d.model,d.year,d.engine)),?)>0", term);
    const matches = conditions.join(' AND ');
    const { rows } = await this.pool.query(
      `WITH cars AS (
        SELECT d.id,d.store_id,d.make,d.model,d.year,d.engine,d.updated_at,
          coalesce(s.auto_profile->'demo'='true'::jsonb,false) AS demo,
          s.business_name,s.region,s.city,s.commune,
          ${this.approved()} AS verified,coalesce(${founderSql},false) AS founder,
          (${matches}) AS direct, d.id=ANY($1::uuid[]) AS linked
        FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id
        WHERE ${this.publicDonorCondition()} AND ${this.eligible()}
          AND (d.id=ANY($1::uuid[]) OR (${matches}))
      ), direct_page AS (
        SELECT id FROM cars WHERE direct ORDER BY verified DESC,updated_at DESC,id LIMIT ${pageSize} OFFSET $2
      ), selected AS (
        SELECT * FROM cars WHERE linked OR id IN (SELECT id FROM direct_page)
      ), counts AS (
        SELECT donor_id,count(*)::int total FROM (${this.partSelect(true)}
          AND loc.locations IS NOT NULL AND p.donor_id IN (SELECT id FROM selected)) visible GROUP BY donor_id
      )
      SELECT d.id,d.store_id,d.make,d.model,d.year,d.engine,d.business_name,d.region,d.city,d.commune,
        d.verified,d.founder,d.demo,(SELECT count(*) FROM cars WHERE direct) AS car_total,
        (SELECT coalesce(m.thumbnail_url,m.url) FROM findi.auto_media m
         WHERE m.target_type='auto' AND m.target_id=d.id AND NOT m.private
         ORDER BY m.created_at,m.id LIMIT 1) AS thumbnail_url,
        coalesce(counts.total,0) AS part_count
      FROM selected d LEFT JOIN counts ON counts.donor_id=d.id
      ORDER BY d.verified DESC,d.updated_at DESC,d.id`, params);
    const donors = rows.map(({ car_total, ...car }) => car);
    return { donors, carTotal: Number(rows[0]?.car_total ?? 0) };
  }
  private async listedParts(donorId: string) {
    // Use the public visibility rules, without limiting the checklist to one catalog page.
    const sql = this.partSelect(false, 'true',
      'p.id,p.name,p.part_number AS "partNumber",loc.price,loc.locations IS NOT NULL AS available');
    return (await this.pool.query(sql + ' AND p.donor_id=$1 ORDER BY p.name,p.id', [donorId])).rows;
  }
  async part(partId: string) {
    const p = await this.one(this.partSelect() + ' AND p.id=$1', [id(partId)]);
    if (!p) {
      const offer=await this.one('SELECT p.*,s.photos_enabled,s.locations,s.name shop'+ageFields+externalFrom+' AND p.id=$1',[partId]);
      if(offer)return externalPart(offer);
    }
    if (!p) problem('PART_NOT_FOUND', 'La pieza no está publicada.', 404);
    const result = await this.publicPart(p);
    result.store.id = p.business_id;
    return p.donor_id ? { ...result, listedParts: await this.listedParts(p.donor_id) } : result;
  }
  async donor(donorId: string) {
    const d = await this.one(
      `SELECT d.*,s.*,${this.approved()} AS approved,d.id AS donor_id FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id WHERE d.id=$1 AND ${this.publicDonorCondition()} AND ${this.eligible()}`,
      [id(donorId)],
    );
    if (!d) problem('DONOR_NOT_FOUND', 'El auto no está publicado.', 404);
    const inventory = await this.catalog({ storeId: d.store_id, donorId: d.donor_id });
    return {
      id: d.donor_id,
      make: d.make,
      model: d.model,
      year: d.year,
      engine: d.engine,
      details: d.details,
      store: this.publicStore(d),
      media: await this.mediaFor('auto', d.donor_id),
      parts: inventory.items.filter(p => p.donor?.id === d.donor_id),
      hasMoreParts: inventory.hasMore,
      listedParts: await this.listedParts(d.donor_id),
    };
  }
  async store(storeId: string) {
    const s = await this.one(
      `SELECT s.*,${this.approved()} AS approved FROM findi.stores s WHERE id=$1 AND ${this.eligible()}`,
      [text(storeId, 160)],
    );
    if (!s) problem('STORE_NOT_FOUND', 'El negocio no está publicado.', 404);
    return {
      ...this.publicStore(s),
      inventory: await this.catalog({ storeId: s.id }),
    };
  }
  async owner(
    a: Actor,
    storeId?: string,
    write = false,
    c: Connection = this.pool,
  ) {
    const s = await this.one(
      `SELECT s.*,u.account_status,u.processing_blocked,${this.approved()} AS approved
       FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE ` +
        (storeId ? 's.id=$1' : 's.owner_id=$1') +
        " AND s.business_type IN ('desarmaduria','repuestera','otros')" +
        (write ? ' FOR UPDATE OF s' : ''),
      [storeId || a.uid],
      c,
    );
    if (!s || (!a.admin && s.owner_id !== a.uid))
      problem('STORE_FORBIDDEN', 'No puedes acceder a este negocio.', 403);
    if (write && !a.verified)
      problem(
        'EMAIL_UNVERIFIED',
        'Verifica tu correo para administrar el negocio.',
        403,
      );
    if (
      write &&
      (s.auto_status === 'suspendido' ||
        s.account_status !== 'activo' ||
        s.processing_blocked)
    )
      problem(
        'STORE_SUSPENDED',
        'El negocio no está habilitado para esta operación.',
        403,
      );
    if (!s.approved) s.auto_verified_at = null;
    return s;
  }
  async changeCatalog(a: Actor, input: any, entryId?: string, remove = false) {
    return this.tx(async (c) => {
      const s = await this.owner(a, undefined, true, c);
      requireFields(
        s.auto_status !== 'pendiente_activacion',
        'Completa la activación del negocio.',
      );
      const entries: CatalogEntry[] = s.auto_private.catalog || [];
      const prior = entryId
        ? entries.find((entry) => entry.id === id(entryId))
        : undefined;
      if (entryId && !prior)
        problem(
          'CATALOG_NOT_FOUND',
          'Esta opción ya no existe en tu catálogo.',
          404,
        );
      const others = entries.filter((entry) => entry.id !== prior?.id);
      if (remove) {
        requireFields(
          prior?.kind !== 'make' ||
            !others.some(
              (entry) =>
                entry.kind === 'model' &&
                normalize(entry.make) === normalize(prior.name),
            ),
          'Elimina o cambia de marca sus modelos antes de quitar esta marca.',
        );
      } else {
        const kind = input?.kind;
        requireFields(
          ['make', 'model', 'part'].includes(kind) &&
            (!prior || prior.kind === kind),
          'Selecciona un tipo de opción válido.',
        );
        const name = text(input.name, kind === 'part' ? 120 : 80);
        requireFields(name, 'Escribe el nombre de la opción.');
        const base = kind === 'part' ? [] : await this.vehicleOptions(c);
        const same = (left: unknown, right: unknown) =>
          normalize(left) === normalize(right);
        const make =
          kind === 'model'
            ? base.find((vehicle) => same(vehicle.make, input.make))?.make ||
              others.find(
                (entry) =>
                  entry.kind === 'make' && same(entry.name, input.make),
              )?.name
            : undefined;
        if (kind === 'model')
          requireFields(make, 'Selecciona una marca del catálogo.');
        const duplicate =
          others.some(
            (entry) =>
              entry.kind === kind &&
              same(entry.name, name) &&
              same(entry.make, make),
          ) ||
          (kind === 'make' &&
            base.some((vehicle) => same(vehicle.make, name))) ||
          (kind === 'model' &&
            base.some(
              (vehicle) =>
                same(vehicle.make, make) && same(vehicle.model, name),
            )) ||
          (kind === 'part' &&
            ['Portalón', ...Object.values(SUGGESTIONS).flat()].some((part) =>
              same(part, name),
            ));
        requireFields(
          !duplicate,
          'Esta opción ya está disponible en el catálogo.',
        );
        if (prior?.kind === 'make') {
          for (const entry of others)
            if (entry.kind === 'model' && same(entry.make, prior.name))
              entry.make = name;
        }
        others.push({
          id: prior?.id || randomUUID(),
          kind,
          name,
          ...(make ? { make } : {}),
        });
      }
      await c.query('UPDATE findi.stores SET auto_private=$2 WHERE id=$1', [
        s.id,
        { ...s.auto_private, catalog: others },
      ]);
      await this.audit(
        a,
        remove ? 'remove_catalog_entry' : 'save_catalog_entry',
        s.id,
        '',
        c,
      );
      return { catalog: others };
    });
  }
  sellerPlans() {
    if (!this.salesEnabled) return [SELLER_PLANS[0]];
    return SELLER_PLANS.filter((p) => p.id !== 'basica' || this.billing?.enabled(p)).map((plan) => ({
      ...plan,
      available: plan.id === 'gratis' || !!this.billing?.enabled(plan),
      ...(plan.id !== 'gratis' && plan.id !== 'basica' &&
      this.billing?.enabled(plan) &&
      ['card', 'both'].includes(this.billing.config.mode)
        ? {
            publicKey: this.billing.config.publicKey,
            hosted: this.billing.config.mode === 'both',
          }
        : {}),
    }));
  }
  async saveSubscription(
    c: Connection,
    store: any,
    subscription: Subscription,
  ) {
    await c.query('UPDATE findi.stores SET auto_private=$2 WHERE id=$1', [
      store.id,
      { ...store.auto_private, subscription },
    ]);
  }
  private async commitBilling(
    storeId: string,
    expected: Subscription,
    next: Subscription,
    operation:
      'evidence' | 'cancel' | 'recovery' | 'claim' | 'abandon' = 'evidence',
    operator?: Actor,
  ) {
    return this.tx(async (c) => {
      const store = await this.one(
        'SELECT id,auto_private FROM findi.stores WHERE id=$1 FOR UPDATE',
        [storeId],
        c,
      );
      const current: Subscription | undefined =
        store?.auto_private.subscription;
      if (!current || current.reference !== expected.reference)
        return problem(
          'BILLING_CHANGED',
          'La suscripción cambió. Actualiza el estado.',
          409,
        );
      if ((current.version ?? 0) !== (expected.version ?? 0)) {
        // A confirmed cancellation can merge with a newer payment check, never vice versa.
        if (
          operation === 'cancel' &&
          next.status === 'cancelled' &&
          next.remoteId &&
          current.remoteId === next.remoteId
        )
          next = {
            ...current,
            cancelledAt: next.cancelledAt,
            expiredAt: next.expiredAt ?? current.expiredAt,
            authorizationObserved:
              current.authorizationObserved || next.authorizationObserved,
            settlementPending: true,
            status: 'cancelled',
            checkoutUrl: undefined,
            nextPayment: undefined,
          };
        else
          return problem(
            'BILLING_CHANGED',
            'Actualiza el estado para ver el último cambio.',
            409,
          );
      }
      if (
        (operation === 'claim' || operation === 'abandon') &&
        (current.status !== 'creating' ||
          current.remoteId ||
          current.dispatchState !== 'prepared')
      )
        return problem(
          'BILLING_CHANGED',
          'Actualiza el estado antes de continuar.',
          409,
        );
      if (operation === 'abandon' && operator)
        await this.audit(
          operator,
          'billing_abandon_unsent',
          storeId,
          current.reference,
          c,
        );
      if (current.agreement) {
        next.agreement = current.agreement;
        if (process.env.TROVIO_RESEND_ENABLED === 'true' &&
            (next.status === 'authorized' || !!next.paidUntil) &&
            current.status !== 'authorized' && !current.paidUntil) {
          await this.notice(c, 'contract/' + current.reference, current.payerEmail,
            'Trovio · Confirmación de suscripción', {kind:'contract', copy:current.agreement.copy});
        }
      }
      next.version = (current.version ?? 0) + 1;
      await this.saveSubscription(c, store, next);
      if (operation === 'recovery' && operator)
        await this.audit(
          operator,
          'billing_recovery',
          storeId,
          'verified_remote',
          c,
        );
      return next;
    });
  }
  async startSubscription(
    a: Actor,
    planId: string,
    card?: CardInput,
    payerEmail = a.email,
    beforeVerification = false,
  ) {
    if (!this.salesEnabled) return problem('BILLING_DISABLED','Las nuevas suscripciones están pausadas.',403);
    const payer = email(payerEmail);
    const billing = this.billing;
    if (!billing)
      return problem(
        'BILLING_NOT_CONFIGURED',
        'Los cobros no están habilitados.',
        503,
      );
    const plan = SELLER_PLANS.find(
      (p): p is PaidPlan => p.id !== 'gratis' && p.id === planId,
    );
    if (!plan) return problem('PLAN_INVALID', 'Selecciona un plan pagado.');
    if (!billing.enabled(plan))
      return problem(
        'BILLING_DISABLED',
        'El plan aún no está habilitado.',
        503,
      );
    if (plan.id === 'basica' && card)
      return problem('PLAN_INVALID', 'Usa el enlace de Mercado Pago.');
    const owned = await this.owner(a);
    if (isFounder(owned.auto_private)) problem('PLAN_INVALID','El plan Fundador ya incluye las funcionalidades disponibles.',409);
    const checkConsent = (verified: boolean) => {
      if (!verified && beforeVerification !== true)
        problem('VERIFICATION_CONSENT_REQUIRED', 'Verifica tu negocio gratis o acepta expresamente el cobro antes de la verificación.', 409);
    };
    checkConsent(!!owned.auto_verified_at);
    if (
      billing.config.mode === 'card' ||
      (billing.config.mode === 'both' && card)
    ) {
      requireFields(
        typeof card?.token === 'string' &&
          /^[a-zA-Z0-9_-]{16,128}$/.test(card.token) &&
          (card.device === undefined ||
            (typeof card.device === 'string' &&
              /^[a-zA-Z0-9_-]{1,160}$/.test(card.device))),
        'Verifica la tarjeta en el formulario seguro.',
      );
      await billing.verifyTemplate(plan);
    } else requireFields(!card, 'Este plan se autoriza en Mercado Pago.');
    // Recheck a cancelled contract before replacing it, without a row lock.
    const previous: Subscription | undefined = owned.auto_private.subscription;
    if (
      previous &&
      previous.status === 'cancelled' &&
      previous.remoteId &&
      currentSellerPlan(previous).id === 'gratis'
    ) {
      const checked = await billing.refresh(previous);
      await this.commitBilling(owned.id, previous, checked);
    }
    const reference = randomUUID();
    const { storeId, reserved } = await this.tx(async (c) => {
      const store = await this.owner(a, undefined, true, c);
      requireFields(
        store.auto_status !== 'pendiente_activacion',
        'Completa la activación del negocio.',
      );
      checkConsent(!!store.auto_verified_at);
      const acceptedAt = new Date().toISOString();
      const agreement = {
        version: legalVersion, acceptedAt, beforeVerification,
        copy: contractCopy(plan, acceptedAt, beforeVerification),
      };
      const logConsent = (ref: string) => this.audit(a, 'subscription_consent', store.id,
        JSON.stringify({ref, plan:plan.id, monthlyClp:plan.monthlyClp, version:legalVersion, acceptedAt, beforeVerification, verified:!!store.auto_verified_at}), c);
      const prior: Subscription | undefined = store.auto_private.subscription;
      if (
        prior &&
        (prior.status !== 'cancelled' ||
          needsSettlement(prior) ||
          currentSellerPlan(prior).id !== 'gratis')
      ) {
        if (needsSettlement(prior) && currentSellerPlan(prior).id === 'gratis')
          return problem(
            'BILLING_ALREADY_EXISTS',
            'Estamos verificando los últimos cobros. Actualiza el estado o contacta a soporte antes de contratar.',
            409,
          );
        if (prior.status === 'creating')
          return problem(
            'BILLING_PENDING',
            'Estamos verificando el intento anterior. Actualiza el estado antes de contratar.',
            409,
          );
        if (prior.status === 'pending' && prior.payerEmail !== payer)
          return problem(
            'BILLING_PAYER_CHANGED',
            'El enlace pendiente corresponde a otro correo. Cancela esa solicitud antes de cambiarlo.',
            409,
          );
        if (
          prior.status === 'pending' &&
          prior.planId === plan.id &&
          prior.remoteId &&
          prior.amount === plan.monthlyClp &&
          !card
        ) {
          await logConsent(prior.reference);
          const resumed = {...prior, agreement};
          await this.saveSubscription(c, store, resumed);
          return { storeId: store.id, reserved: resumed };
        }
        return problem(
          'BILLING_ALREADY_EXISTS',
          'Cancela la solicitud anterior y espera a que termine el período pagado antes de contratar otro plan.',
          409,
        );
      }
      if (card) {
        // A one-way fingerprint prevents replay across stores, tabs and new reservations.
        const claim = await c.query(
          "INSERT INTO findi.auto_outbox(event_key,email,subject,payload,state,sent_at) VALUES($1,'','',$2,'enviado',now()) ON CONFLICT(event_key) DO NOTHING RETURNING id",
          ['card-used:' + hash(card.token), { kind: 'card-used' }],
        );
        if (!claim.rows.length)
          return problem(
            'BILLING_TOKEN_USED',
            'Vuelve a ingresar la tarjeta en el formulario seguro.',
            409,
          );
      }
      if (prior) {
        const { remoteId, reference, amount, planId, periods, template } =
          prior;
        store.auto_private.billingHistory = [
          ...(store.auto_private.billingHistory || []),
          {
            remoteId,
            reference,
            amount,
            planId,
            periods,
            template,
            paymentState: prior.paymentState,
            consentAt: prior.consentAt,
            agreement: prior.agreement,
            expiredAt: prior.expiredAt,
            cancelledAt: prior.cancelledAt,
          },
        ];
      }
      const reserved: Subscription = {
        reference,
        planId: plan.id,
        amount: plan.monthlyClp,
        payerEmail: payer,
        status: 'creating',
        dispatchState: 'prepared',
        consentAt: acceptedAt,
        agreement,
        template: card ? billing.config.templates?.[plan.id] : undefined,
      };
      await logConsent(reference);
      await this.saveSubscription(c, store, reserved);
      return { storeId: store.id, reserved };
    });
    // A crash before this CAS leaves a provably unsent reservation. After the
    // claim commits, even an interrupted transport is treated as uncertain.
    const attempt = reserved.remoteId
      ? reserved
      : await this.commitBilling(
          storeId,
          reserved,
          { ...reserved, dispatchState: 'claimed' },
          'claim',
        );
    let next: Subscription;
    try {
      next = reserved.remoteId
        ? await billing.refresh(reserved)
        : await billing.create(attempt, plan, card);
    } catch (e) {
      if (e instanceof AutoError && e.code === 'BILLING_CARD_REJECTED')
        await this.commitBilling(storeId, attempt, {
          ...attempt,
          status: 'cancelled',
          paymentState: 'rejected',
          cancelledAt: new Date().toISOString(),
        });
      throw e;
    }
    const saved = await this.commitBilling(storeId, attempt, next);
    return {
      checkoutUrl: saved.status === 'pending' ? saved.checkoutUrl : null,
      subscription: publicSubscription(saved),
    };
  }
  async refreshSubscription(a: Actor, cancel = false) {
    const billing = this.billing;
    if (!billing)
      return problem(
        'BILLING_NOT_CONFIGURED',
        'Los cobros no están habilitados.',
        503,
      );
    if (!a.verified)
      return problem(
        'EMAIL_UNVERIFIED',
        'Verifica tu correo para administrar tu suscripción.',
        403,
      );
    const store = await this.owner(a);
    const prior: Subscription | undefined = store.auto_private.subscription;
    if (!prior || (prior.status === 'cancelled' && (!prior.remoteId || cancel)))
      return { subscription: publicSubscription(prior) };
    if (
      cancel &&
      prior.status === 'creating' &&
      prior.dispatchState === 'prepared' &&
      !prior.remoteId
    ) {
      const closed = await this.commitBilling(
        store.id,
        prior,
        { ...prior, status: 'cancelled', dispatchState: 'abandoned' },
        'abandon',
        a,
      );
      return { subscription: publicSubscription(closed) };
    }
    const next = cancel
      ? await billing.cancel(prior)
      : prior.remoteId
        ? await billing.refresh(prior)
        : await billing.recover(prior);
    if (!next) return { subscription: publicSubscription(prior) };
    return {
      subscription: publicSubscription(
        await this.commitBilling(
          store.id,
          prior,
          next,
          cancel ? 'cancel' : 'evidence',
        ),
      ),
    };
  }
  private requireBillingOperator(a: Actor) {
    if (!a.admin)
      problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    if (!a.verified || !['phone', 'totp'].includes(a.secondFactor || ''))
      problem('MFA_REQUIRED', 'Verifica el correo y el segundo factor.', 403);
  }
  async billingReview(a: Actor) {
    this.requireBillingOperator(a);
    const reservations = (
      await this.pool.query(
        `SELECT id AS "storeId", s->>'reference' AS reference,
      s->>'status' AS status,s->>'legacyReview' AS "legacyReview",s->>'consentAt' AS "consentAt",s->>'planId' AS "planId"
      FROM findi.stores CROSS JOIN LATERAL (SELECT auto_private->'subscription' AS s) sub
      WHERE s->>'legacyReview'='true' OR (s->>'status'='creating' AND coalesce(s->>'consentAt','') <= $1)
        OR (s->>'status'='cancelled' AND s->>'remoteId' IS NOT NULL AND coalesce(s->>'settlementPending','true')='true')
      ORDER BY coalesce(s->>'consentAt',''),id`,
        [new Date(Date.now() - 86400000).toISOString()],
      )
    ).rows;
    const exhausted = (
      await this.pool
        .query(`SELECT id,attempts,created_at FROM findi.auto_outbox
      WHERE payload->>'kind' IN ('billing','billing_reconcile') AND attempts>=12 AND
      (state='fallido' OR (state='enviando' AND available_at<now())) ORDER BY created_at`)
    ).rows;
    await this.audit(a, 'billing_review', 'billing');
    return { reservations, exhausted };
  }
  // Keep evidence outside the application. A support ticket cannot grant access or unlock billing.
  async recordBillingCase(
    a: Actor,
    storeId: string,
    reference: string,
    ticket: string,
  ) {
    this.requireBillingOperator(a);
    requireFields(
      typeof ticket === 'string' && /^MP-[0-9]{3,24}$/.test(ticket),
    );
    return this.tx(async (c) => {
      const row = await this.one(
        'SELECT auto_private FROM findi.stores WHERE id=$1 FOR UPDATE',
        [storeId],
        c,
      );
      const s: Subscription | undefined = row?.auto_private.subscription;
      if (
        !s ||
        !reference ||
        s.reference !== reference ||
        !(s.status === 'creating' || needsSettlement(s) || s.legacyReview)
      )
        return problem('BILLING_CHANGED', 'Revisa la solicitud actual.', 409);
      await this.audit(a, 'billing_case', storeId, reference + ' ' + ticket, c);
      return { recorded: true };
    });
  }
  // Read-only at the provider. No operator-supplied status, amount or expiry.
  async reconcileBilling(a: Actor, storeId: string, remoteId: string) {
    this.requireBillingOperator(a);
    requireFields(
      typeof remoteId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(remoteId),
    );
    if (!this.billing)
      return problem('BILLING_NOT_CONFIGURED', 'Cobros sin configurar.', 503);
    const store = await this.one(
      'SELECT auto_private FROM findi.stores WHERE id=$1',
      [storeId],
    );
    const prior: Subscription | undefined = store?.auto_private.subscription;
    if (
      !prior ||
      !(
        prior.status === 'creating' ||
        needsSettlement(prior) ||
        prior.legacyReview
      ) ||
      (prior.remoteId && prior.remoteId !== remoteId)
    )
      return problem('BILLING_CHANGED', 'Revisa la solicitud actual.', 409);
    const checked = await this.billing.refresh({ ...prior, remoteId });
    const result = await this.commitBilling(
      storeId,
      prior,
      checked,
      'recovery',
      a,
    );
    return {
      status: result.status,
      settlementPending: needsSettlement(result),
    };
  }
  async retryBillingEvent(a: Actor, jobId: string) {
    this.requireBillingOperator(a);
    return this.tx(async (c) => {
      const retried = await c.query(
        `UPDATE findi.auto_outbox SET state='pendiente',attempts=0,available_at=now(),last_error=NULL
        WHERE id=$1 AND payload->>'kind' IN ('billing','billing_reconcile') AND attempts>=12
        AND (state='fallido' OR (state='enviando' AND available_at<now())) RETURNING id`,
        [id(jobId)],
      );
      if (!retried.rows.length)
        return problem(
          'BILLING_JOB_UNAVAILABLE',
          'El aviso no está agotado.',
          409,
        );
      await this.audit(a, 'billing_retry', jobId, '', c);
      return { queued: true };
    });
  }
  async billingEvent(event: { type: EventType; id: string; key: string }) {
    const billing = this.billing;
    if (!billing) throw Error('BILLING_DISABLED');
    const locator = await billing.notification(event.type, event.id);
    if (!locator) return;
    const params = [
      locator.remote ?? null,
      locator.reference || null,
      locator.payment ?? null,
    ];
    const store = await this.one(
      `SELECT id,auto_private FROM findi.stores WHERE
      auto_private->'subscription'->>'remoteId'=$1 OR auto_private->'subscription'->>'reference'=$2 OR
      (auto_private->'subscription'->'periods') ? $3`,
      params,
    );
    const prior: Subscription | undefined = store?.auto_private.subscription;
    if (!prior) {
      // Late reversals are recorded against the original contract, never the new quota.
      const archived = await this.one(
        `SELECT id,h FROM findi.stores CROSS JOIN LATERAL jsonb_array_elements(auto_private->'billingHistory') h
        WHERE h->>'remoteId' IS NOT NULL AND (h->>'remoteId'=$1 OR h->>'reference'=$2 OR (h->'periods') ? $3)`,
        params,
      );
      if (
        !archived ||
        (locator.remote && archived.h.remoteId !== locator.remote)
      )
        throw Error('BILLING_UNMATCHED');
      const checked = await billing.refresh(archived.h, locator.payment);
      await this.tx(async (c) => {
        const row = await this.one(
          'SELECT auto_private FROM findi.stores WHERE id=$1 FOR UPDATE',
          [archived.id],
          c,
        );
        const history = row.auto_private.billingHistory;
        const old = history.find(
          (x: Subscription) => x.reference === checked.reference,
        );
        if (!old || (old.version ?? 0) !== (archived.h.version ?? 0))
          throw Error('BILLING_HISTORY_CHANGED');
        old.periods = checked.periods;
        old.version = (old.version ?? 0) + 1;
        await c.query('UPDATE findi.stores SET auto_private=$2 WHERE id=$1', [
          archived.id,
          row.auto_private,
        ]);
      });
      return;
    }
    if (prior.deliveries?.includes(event.key)) return;
    const remoteId = prior.remoteId || locator.remote;
    if (
      !remoteId ||
      (locator.remote && prior.remoteId && prior.remoteId !== locator.remote)
    )
      throw Error('BILLING_UNMATCHED');
    const next = await billing.refresh({ ...prior, remoteId }, locator.payment);
    next.deliveries = [event.key, ...(prior.deliveries || [])].slice(0, 32);
    await this.commitBilling(store.id, prior, next);
  }
  async syncSubscriptions() {
    const billing = this.billing;
    if (!billing) return;
    const cutoff = new Date().toISOString();
    // Claim a fair batch in one short statement. Failed and slow merchants rotate too.
    const stores = (
      await this.pool.query(
        `WITH batch AS (
      SELECT id FROM findi.stores WHERE
       (auto_private->'subscription'->>'status' IN ('creating','pending','authorized','paused')
       OR (auto_private->'subscription'->>'status'='cancelled' AND auto_private->'subscription'->>'remoteId' IS NOT NULL AND coalesce(auto_private->'subscription'->>'settlementPending','true')='true')
       OR auto_private->'subscription'->>'paidUntil'>$1)
       ORDER BY coalesce(auto_private->'subscription'->>'attemptedAt',''),id LIMIT 30 FOR UPDATE SKIP LOCKED
    ) UPDATE findi.stores s SET auto_private=jsonb_set(s.auto_private,'{subscription,attemptedAt}',to_jsonb($1::text))
       FROM batch WHERE s.id=batch.id RETURNING s.id,s.auto_private`,
        [cutoff],
      )
    ).rows;
    for (const row of stores) {
      const prior: Subscription = row.auto_private.subscription;
      try {
        if (
          prior.status === 'creating' &&
          prior.dispatchState === 'prepared' &&
          !prior.remoteId &&
          prior.consentAt &&
          Date.parse(prior.consentAt) <= Date.parse(cutoff) - 30 * 60_000
        ) {
          await this.commitBilling(
            row.id,
            prior,
            {
              ...prior,
              status: 'cancelled',
              dispatchState: 'abandoned',
              expiredAt: cutoff,
              cancelledAt: cutoff,
            },
            'abandon',
          );
          continue;
        }
        const next = prior.remoteId
          ? await billing.refresh(prior, undefined, true)
          : await billing.recover(prior);
        if (next)
          await this.commitBilling(
            row.id,
            prior,
            next,
            prior.status === 'pending' && next.expiredAt
              ? 'cancel'
              : 'evidence',
          );
      } catch {
        console.warn('Mercado Pago subscription synchronization failed');
      }
    }
    await this.pool.query(
      `WITH jobs AS (
        SELECT id,created_at FROM findi.auto_outbox
        WHERE payload->>'kind'='billing_reconcile' AND state='pendiente' AND created_at<=$1
        ORDER BY attempts,created_at LIMIT 30 FOR UPDATE SKIP LOCKED
      ), coverage AS (
        SELECT min(coalesce(auto_private->'subscription'->>'checkedAt','')) AS oldest
        FROM findi.stores WHERE
        (auto_private->'subscription'->>'status' IN ('creating','pending','authorized','paused') OR auto_private->'subscription'->>'paidUntil' > $2
          OR (auto_private->'subscription'->>'status'='cancelled' AND auto_private->'subscription'->>'remoteId' IS NOT NULL AND coalesce(auto_private->'subscription'->>'settlementPending','true')='true'))
      ), checks AS (
        SELECT jobs.id, oldest IS NULL OR oldest>=to_char(jobs.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS done
        FROM jobs CROSS JOIN coverage
      )
      UPDATE findi.auto_outbox o SET attempts=o.attempts+1,
        state=CASE WHEN checks.done THEN 'enviado' WHEN o.attempts>=11 THEN 'fallido' ELSE 'pendiente' END,
        sent_at=CASE WHEN checks.done THEN now() END,
        last_error=CASE WHEN NOT checks.done AND o.attempts>=11 THEN 'BILLING_REVIEW_REQUIRED' END
      FROM checks WHERE o.id=checks.id`,
      [cutoff, cutoff],
    );
  }
  async featurePart(a: Actor, partId: string, enabled: boolean) {
    requireFields(
      typeof enabled === 'boolean',
      'Indica si quieres destacar la pieza.',
    );
    return this.tx(async (c) => {
      const store = await this.owner(a, undefined, true, c);
      const plan = storeSellerPlan(store.auto_private);
      const part = await this.one(
        "SELECT p.*,EXISTS(SELECT FROM findi.auto_part_offers o JOIN findi.auto_branches b ON b.id=o.branch_id WHERE o.part_id=p.id AND o.stock>0 AND o.state='publicado' AND b.status='active' AND NOT b.suspended) AS has_stock FROM findi.auto_parts p WHERE id=$1 AND store_id=$2 FOR UPDATE",
        [id(partId), store.id],
        c,
      );
      if (!part) return problem('PART_NOT_FOUND', 'Pieza no encontrada.', 404);
      // A downgrade may leave older selections beyond the current limit.
      // Retire those first so removing one actually frees a slot.
      if (plan.featuredLimit !== null) await c.query(
        `UPDATE findi.auto_parts SET featured_at=NULL WHERE id IN (
        SELECT id FROM findi.auto_parts WHERE store_id=$1 AND featured_at IS NOT NULL
        ORDER BY featured_at DESC,confirmed_at DESC,id OFFSET $2)`,
        [store.id, plan.featuredLimit],
      );
      if (enabled) {
        if (plan.featuredLimit === 0)
          return problem(
            'PLAN_REQUIRED',
            'Tu plan no incluye destacados.',
            403,
          );
        requireFields(
          store.auto_status === 'activo' &&
            !part.globally_blocked &&
            (plan.branchLimit > 1 ? part.has_stock : isActiveListing(part)),
          'Solo puedes destacar piezas publicadas y disponibles.',
        );
        const { n } = await this.one(
          (plan.branchLimit > 1)
            ? 'SELECT count(*)::int n FROM findi.auto_parts WHERE store_id=$1 AND featured_at IS NOT NULL AND id<>$2'
            : "SELECT count(*)::int n FROM findi.auto_parts WHERE store_id=$1 AND featured_at IS NOT NULL AND id<>$2 AND state='publicado' AND availability='disponible' AND stock>0",
          [store.id, part.id],
          c,
        );
        if (plan.featuredLimit !== null && n >= plan.featuredLimit)
          return problem(
            'FEATURE_LIMIT',
            'Quita otro destacado antes de continuar.',
            409,
          );
      }
      await c.query(
        'UPDATE findi.auto_parts SET featured_at=CASE WHEN $2 THEN coalesce(featured_at,now()) END WHERE id=$1',
        [part.id, enabled],
      );
      return { saved: true };
    });
  }
  async statistics(a: Actor) {
    const store = await this.owner(a);
    const plan = storeSellerPlan(store.auto_private);
    const days = plan.statsDays;
    const result = await this.pool.query(
      `
      WITH dates AS (SELECT (now() AT TIME ZONE 'America/Santiago')::date AS today)
      SELECT p.id,p.name,today-d.day AS age,sum(d.views)::int views,sum(d.calls)::int calls,sum(d.whatsapp)::int whatsapp,sum(d.appearances)::int appearances,sum(d.sponsored)::int sponsored,sum(d.position_sum)::float8 positions
      FROM findi.auto_branch_daily d JOIN findi.auto_parts p ON p.id=d.part_id CROSS JOIN dates
      WHERE d.store_id=$1 AND d.day>=today-($2::int-1) AND d.day<today+1 GROUP BY p.id,today,d.day`,
      [store.id, days],
    );
    const empty = () => ({
      views: 0,
      calls: 0,
      whatsapp: 0,
      appearances: 0,
      sponsored: 0,
      positions: 0,
    });
    const totals = empty();
    const daily = Array.from({ length: days }, (_, i) => ({
      ago: days - i - 1,
      ...empty(),
    }));
    const parts = new Map<
      string,
      ReturnType<typeof empty> & { id: string; name: string }
    >();
    for (const row of result.rows) {
      const part = parts.get(row.id) ?? {
        id: row.id,
        name: row.name,
        ...empty(),
      };
      for (const key of [
        'views',
        'calls',
        'whatsapp',
        'appearances',
        'sponsored',
        'positions',
      ] as const) {
        totals[key] += row[key];
        daily[days - 1 - row.age][key] += row[key];
        part[key] += row[key];
      }
      parts.set(row.id, part);
    }
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Santiago',
    }).format(new Date());
    return {
      today,
      days,
      totals,
      ...((plan.branchLimit > 1)
        ? {
            inventory: await this.one(
              `SELECT count(DISTINCT o.part_id)::int AS products,coalesce(sum(o.stock),0)::bigint::text AS units
      FROM findi.auto_part_offers o JOIN findi.auto_parts p ON p.id=o.part_id JOIN findi.auto_branches b ON b.id=o.branch_id
      WHERE o.store_id=$1 AND b.status='active' AND NOT b.suspended AND NOT p.globally_blocked AND o.state='publicado' AND o.stock>0`,
              [store.id],
            ),
          }
        : {}),
      ...(plan.advancedStats
        ? {
            daily,
            parts: [...parts.values()].sort((a, b) => b.views - a.views),
          }
        : {}),
    };
  }
  async inventory(a: Actor) {
    const s = await this.owner(a);
    const plan = storeSellerPlan(s.auto_private);
    const active = plan.branchLimit > 1 ? anyActiveOfferSql('p') : "state='publicado' AND stock>0 AND availability='disponible'";
    const donors = (
      await this.pool.query(
        'SELECT * FROM findi.auto_donors WHERE store_id=$1 ORDER BY updated_at DESC,id',
        [s.id],
      )
    ).rows;
    const parts = (
      await this.pool.query(
        `SELECT p.*, (${active}) AS plan_active, row_number() OVER (PARTITION BY (${active}) ORDER BY featured_at DESC NULLS LAST,confirmed_at DESC,id)::int AS position,
        row_number() OVER (PARTITION BY (${active}), (donor_id IS NULL) ORDER BY confirmed_at DESC,id)::int AS recent_position,
        row_number() OVER (PARTITION BY (${active}), (donor_id IS NULL) ORDER BY featured_at DESC NULLS LAST,confirmed_at DESC,id)::int AS loose_position
      FROM findi.auto_parts p WHERE store_id=$1 ORDER BY updated_at DESC,id`,
        [s.id],
      )
    ).rows;
    const visibleDonors = new Set(donors.filter(d => d.state === 'publicado').map(d => d.id).sort().slice(0, plan.donorLimit ?? undefined));
    const allMedia = (
      await this.pool.query(
        'SELECT id,target_type,target_id,url,thumbnail_url FROM findi.auto_media WHERE store_id=$1 AND NOT private ORDER BY created_at,id',
        [s.id],
      )
    ).rows;
    const images = (type: string, target: string) =>
      allMedia
        .filter((m) => m.target_type === type && m.target_id === target)
        .map(({ id, url, thumbnail_url }) => ({ id, url, thumbnail_url }));
    return {
      store: {
        ...this.publicStore(s, true),
        verificationNotice: (await this.one("SELECT CASE WHEN status='expirado' OR (status IN ('esperando','avisado') AND expires_at<=now()) THEN 'Código expirado' WHEN status='esperando' THEN 'Esperando evidencia' WHEN status='avisado' THEN 'Envío informado' WHEN status='revision' THEN 'En revisión' WHEN status='corregir' THEN 'Correcciones solicitadas · '||reason WHEN status='rechazado' THEN 'Solicitud rechazada · '||reason END AS label FROM findi.store_reviews WHERE store_id=$1 ORDER BY created_at DESC LIMIT 1",[s.id]))?.label,
        status: s.auto_status,
        verified: !!s.auto_verified_at,
        email: a.email,
        private: {
          ...s.auto_private,
          subscription: undefined,
          billingHistory: undefined,
          address:
            s.auto_private.address || s.auto_profile.address || s.address || '',
          responsibleName: s.auto_responsible_name,
          responsibleRut: s.auto_responsible_rut,
        },
      },
      sellerPlan: {
        ...plan,
        featuredCount: parts.filter(
          (p) =>
            p.featured_at &&
            (plan.featuredLimit === null || p.position <= plan.featuredLimit) &&
            p.plan_active,
        ).length,
        available: true,
        activeCount: parts.filter(p => !p.donor_id && p.plan_active).length,
        donorCount: donors.filter(d => d.state === 'publicado').length,
        linkedCount: parts.filter(p => p.donor_id && p.plan_active).length,
      },
      showFounderWelcome: plan.id === 'fundador' && s.auto_private.founderWelcomePending === true,
      subscription: publicSubscription(s.auto_private.subscription),
      catalog: s.auto_private.catalog || [],
      donors: await Promise.all(
        donors.map(async (d) => ({
          ...d,
          overLimit: d.state === 'publicado' && !visibleDonors.has(d.id),
          media: images('auto', d.id),
        })),
      ),
      parts: await Promise.all(
        parts.map(async (p) => ({
          ...p,
          overLimit: p.donor_id
            ? p.plan_active && !visibleDonors.has(p.donor_id)
            : plan.activeLimit !== null && p.plan_active &&
              (plan.featuredLimit !== 0 ? p.loose_position : p.recent_position) > plan.activeLimit,
          featured:
            !!p.featured_at &&
            (plan.featuredLimit === null || p.position <= plan.featuredLimit) &&
            p.plan_active,
          media: images('pieza', p.id),
          legacyPhoto: p.photo?.url
            ? { url: p.photo.url, thumbnail_url: p.photo.thumbnailUrl }
            : null,
          effectiveAvailability: effectiveAvailability(p),
        })),
      ),
    };
  }
  async saveDonor(a: Actor, input: any) {
    const donorId = id(input.id);
    const state = ['borrador', 'publicado', 'archivado'].includes(input.state)
      ? input.state
      : 'borrador';
    let car = vehicle(input, state === 'publicado');
    if (state === 'publicado')
      requireFields(car.year, 'Indica el año del auto donante.');
    return this.tx(async (c) => {
      const s = await this.owner(a, undefined, true, c);
      requireFields(
        s.auto_status !== 'pendiente_activacion',
        'Completa la activación del negocio.',
      );
      await c.query('SELECT id FROM findi.stores WHERE id=$1 FOR UPDATE', [
        s.id,
      ]);
      const prior = await this.one(
        'SELECT * FROM findi.auto_donors WHERE id=$1 FOR UPDATE',
        [donorId],
        c,
      );
      if (
        prior &&
        (prior.store_id !== s.id || prior.revision !== Number(input.revision))
      )
        problem(
          'REVISION_CONFLICT',
          'El auto cambió. Recarga antes de guardar.',
          409,
        );
      if (!prior && Number(input.revision || 0) !== 0)
        problem('REVISION_CONFLICT', 'Recarga antes de guardar.', 409);
      const plan = storeSellerPlan(s.auto_private);
      if (state === 'publicado' && prior?.state !== 'publicado' && plan.donorLimit !== null) {
        const { count } = await this.one("SELECT count(*)::int AS count FROM findi.auto_donors WHERE store_id=$1 AND state='publicado'", [s.id], c);
        if (count >= plan.donorLimit)
          problem('ACTIVE_DONOR_LIMIT', `Tu plan ${plan.name} permite hasta ${plan.donorLimit} autos en desarme activos. Archiva otro auto o guarda como borrador.`, 409);
      }
      car = { ...car, ...(await this.rememberVehicle(car, c)) };
      const details = {
        version: car.version,
        transmission: car.transmission,
        notes: text(input.notes, 1000),
        vin: optionalVin(input.vin ?? prior?.details?.vin),
      };
      await c.query(
        `INSERT INTO findi.auto_donors(id,store_id,make,model,year,engine,internal_code,state,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO UPDATE SET make=$3,model=$4,year=$5,engine=$6,internal_code=$7,state=$8,details=$9,revision=findi.auto_donors.revision+1,updated_at=now()`,
        [
          donorId,
          s.id,
          car.make,
          car.model,
          car.year,
          car.engine,
          text(input.internalCode, 80) ||
            `AUTO-${donorId.slice(0, 8).toUpperCase()}`,
          state,
          details,
        ],
      );
      await c.query(
        'UPDATE findi.auto_parts SET vehicle_make=$2,vehicle_model=$3,vehicle_year=$4,revision=revision+1 WHERE donor_id=$1',
        [donorId, car.make, car.model, car.year],
      );
      if (state === 'archivado')
        await c.query(
          "UPDATE findi.auto_parts SET state='archivado',featured_at=NULL,published=false,revision=revision+1 WHERE donor_id=$1 AND store_id=$2",
          [donorId, s.id],
        );
      await this.audit(a, 'save_auto', donorId, '', c);
      return { id: donorId };
    });
  }
  async saveParts(a: Actor, inputs: any[], requireComplete = false) {
    requireFields(
      Array.isArray(inputs) && inputs.length > 0 && inputs.length <= 100,
      'Guarda entre una y cien piezas por lote.',
    );
    const seen = new Set();
    const parts = inputs.map((p) => {
      if (!this.branchManagementEnabled && p?.offers !== undefined)
        problem('BRANCH_COMING_SOON', 'Sucursales y equipos estarán disponibles próximamente.', 403);
      const parsed = partInput(p);
      if (requireComplete)
        requireFields(
          parsed.state === 'publicado' && parsed.price !== null,
          'Completa el precio de todas las piezas antes de publicar.',
        );
      requireFields(!seen.has(parsed.id), 'Pieza repetida en el lote.');
      seen.add(parsed.id);
      return { ...parsed, offers: p.offers };
    });
    return this.tx(async (c) => {
      const s = await this.owner(a, undefined, true, c);
      requireFields(
        s.auto_status !== 'pendiente_activacion',
        'Completa la activación del negocio.',
      );
      await c.query('SELECT id FROM findi.stores WHERE id=$1 FOR UPDATE', [
        s.id,
      ]);
      // All inventory mutations acquire the same store row lock. Evaluate the
      // whole batch together so pauses and publications can be combined safely.
      const { count: activeBefore } = await this.one(
        "SELECT count(*)::int AS count FROM findi.auto_parts WHERE store_id=$1 AND donor_id IS NULL AND state='publicado' AND availability='disponible' AND stock>0",
        [s.id],
        c,
      );
      let activeAfter = activeBefore;
      const sellerPlan = storeSellerPlan(s.auto_private);
      const sharedBefore = sellerPlan.branchLimit > 1 && sellerPlan.activeLimit !== null ? await this.activeLooseCount(s.id,c) : null;
      const primary = parts.some((p) => p.offers !== undefined)
        ? await this.one(
            'SELECT id FROM findi.auto_branches WHERE store_id=$1 AND is_primary FOR UPDATE',
            [s.id],
            c,
          )
        : null;
      for (const p of parts) {
        const prior = await this.one(
          'SELECT * FROM findi.auto_parts WHERE id=$1 FOR UPDATE',
          [p.id],
          c,
        );
        if (prior && (prior.store_id !== s.id || prior.revision !== p.revision))
          problem(
            'REVISION_CONFLICT',
            'Una pieza cambió. Recarga antes de guardar.',
            409,
          );
        if (!prior && p.revision !== 0)
          problem('REVISION_CONFLICT', 'Recarga antes de guardar.', 409);
        if (p.offers !== undefined) {
          requireFields(
            sellerPlan.branchLimit > 1 &&
              primary &&
              Array.isArray(p.offers) &&
              p.offers.length > 0,
          );
          const main = p.offers.find((e: any) => e?.branchId === primary.id);
          const original = prior
            ? await this.one(
                'SELECT revision FROM findi.auto_part_offers WHERE part_id=$1 AND branch_id=$2 FOR UPDATE',
                [p.id, primary.id],
                c,
              )
            : null;
          if (main && main.revision !== (original?.revision ?? 0))
            problem('BRANCH_CONFLICT', 'Actualiza la oferta principal.', 409);
          // Project only the primary quantity. An omitted branch remains unchanged.
          p.stock = main ? main.stock : (prior?.stock ?? 0);
          p.availability = p.stock ? 'disponible' : 'vendida';
          p.state = main ? main.state : (prior?.state ?? 'pausado');
          requireFields(
            Number.isInteger(p.stock) &&
              p.stock >= 0 &&
              p.stock <= 99999 &&
              ['borrador', 'publicado', 'pausado', 'archivado'].includes(
                p.state,
              ),
          );
        }
        if (p.donorId) {
          if (p.condition !== 'nuevo') p.details.usage = 'Usada';
          const donor = await this.one(
            'SELECT make,model,year,state FROM findi.auto_donors WHERE id=$1 AND store_id=$2',
            [p.donorId, s.id],
            c,
          );
          if (!donor)
            problem(
              'DONOR_FORBIDDEN',
              'El auto pertenece a otro negocio.',
              403,
            );
          if (p.state === 'publicado' && donor.state !== 'publicado')
            problem('DONOR_NOT_PUBLISHED', 'Publica el auto en desarme antes de publicar sus piezas.', 409);
          p.vehicle = vehicle(donor, false);
        }
        if (p.state === 'publicado')
          requireFields(
            p.vehicle.make && p.vehicle.model && p.vehicle.year,
            'Indica marca, modelo y año del vehículo de referencia.',
          );
        p.vehicle = {
          ...p.vehicle,
          ...(await this.rememberVehicle(p.vehicle, c)),
        };
        p.details = { ...prior?.details, ...p.details };
        p.details.internalCode ||= `PZA-${p.id.slice(0, 8).toUpperCase()}`;
        activeAfter +=
          Number(!p.donorId && isActiveListing(p)) -
          Number(!!prior && !prior.donor_id && isActiveListing(prior));
        await c.query(
          `INSERT INTO findi.auto_parts(id,store_id,donor_id,name,system,part_number,description,price,stock,condition,published,state,availability,details,vehicle_make,vehicle_model,vehicle_year) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT(id) DO UPDATE SET featured_at=CASE WHEN excluded.state='publicado' AND excluded.stock>0 AND excluded.availability='disponible' THEN findi.auto_parts.featured_at END,donor_id=$3,name=$4,system=$5,part_number=$6,description=$7,price=$8,stock=$9,condition=$10,published=$11,state=$12,availability=$13,details=$14,vehicle_make=$15,vehicle_model=$16,vehicle_year=$17,revision=findi.auto_parts.revision+1,confirmed_at=now(),updated_at=now()`,
          [
            p.id,
            s.id,
            p.donorId,
            p.name,
            p.system,
            p.partNumber,
            p.details.description,
            p.price,
            p.stock,
            p.condition,
            p.state === 'publicado',
            p.state,
            p.availability,
            p.details,
            p.vehicle.make,
            p.vehicle.model,
            p.vehicle.year,
          ],
        );
        if (p.offers !== undefined) {
          const projection = await this.one(
            'SELECT revision FROM findi.auto_part_offers WHERE part_id=$1 AND branch_id=$2',
            [p.id, primary.id],
            c,
          );
          await branches(
            this,
            a,
            'offers',
            {
              storeId: s.id,
              partId: p.id,
              revision: p.revision + 1,
              offers: p.offers.map((e: any) =>
                e?.branchId === primary.id
                  ? { ...e, revision: projection.revision }
                  : e,
              ),
            },
            c,
          );
        }
      }
      if (sharedBefore !== null && sellerPlan.activeLimit !== null) await this.enforceSharedQuota(s.id,sharedBefore,c,sellerPlan.activeLimit);
      else if (
        sellerPlan.activeLimit !== null &&
        activeAfter > sellerPlan.activeLimit &&
        activeAfter > activeBefore
      )
        problem(
          'ACTIVE_LISTING_LIMIT',
          `Tu plan ${sellerPlan.name} permite hasta ${sellerPlan.activeLimit} piezas sueltas activas. Tienes ${activeBefore}; pausa o marca como vendidas otras piezas, o guarda como borrador.`,
          409,
        );
      await this.audit(a, 'save_parts', s.id, String(parts.length), c);
      return {
        saved: parts.length,
        published: parts.filter((p) => p.state === 'publicado').length,
        drafts: parts.filter((p) => p.state === 'borrador').length,
      };
    });
  }
  async deleteInventory(
    a: Actor,
    type: 'auto' | 'pieza',
    target: string,
    revision: number,
  ) {
    const targetId = id(target);
    return this.tx(async (c) => {
      const store = await this.owner(a, undefined, true, c);
      requireFields(
        store.auto_status !== 'pendiente_activacion',
        'Completa la activación del negocio.',
      );
      await c.query('SELECT id FROM findi.stores WHERE id=$1 FOR UPDATE', [
        store.id,
      ]);
      const table = type === 'auto' ? 'auto_donors' : 'auto_parts';
      const prior = await this.one(
        `SELECT * FROM findi.${table} WHERE id=$1 AND store_id=$2 FOR UPDATE`,
        [targetId, store.id],
        c,
      );
      if (!prior)
        problem('INVENTORY_NOT_FOUND', 'Elemento no encontrado.', 404);
      if (prior.revision !== Number(revision))
        problem(
          'REVISION_CONFLICT',
          'El inventario cambió. Recarga antes de eliminar.',
          409,
        );
      const pieceIds =
        type === 'auto'
          ? (
              await c.query(
                'SELECT id FROM findi.auto_parts WHERE donor_id=$1 AND store_id=$2 FOR UPDATE',
                [targetId, store.id],
              )
            ).rows.map((p) => p.id)
          : [targetId];
      const media = (
        await c.query(
          "SELECT * FROM findi.auto_media WHERE store_id=$1 AND ((target_type='auto' AND target_id=$2) OR (target_type='pieza' AND target_id=ANY($3::uuid[]))) FOR UPDATE",
          [store.id, type === 'auto' ? targetId : null, pieceIds],
        )
      ).rows;
      for (const m of media) {
        if (!m.private && m.storage_path && m.thumbnail_path)
          await c.query(
            "INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES($1,'','',$2) ON CONFLICT(event_key) DO NOTHING",
            [
              `cleanup:${m.storage_path}`,
              { kind: 'cleanup', paths: [m.storage_path, m.thumbnail_path] },
            ],
          );
      }
      await c.query('DELETE FROM findi.auto_media WHERE id=ANY($1::uuid[])', [
        media.map((m) => m.id),
      ]);
      await c.query(`DELETE FROM findi.${table} WHERE id=$1 AND store_id=$2`, [
        targetId,
        store.id,
      ]);
      await this.audit(
        a,
        'delete_' + type,
        targetId,
        String(pieceIds.length),
        c,
      );
      return { removed: true, piecesRemoved: pieceIds.length };
    });
  }
  async confirmParts(a: Actor, ids: string[]) {
    requireFields(Array.isArray(ids) && ids.length > 0 && ids.length <= 100);
    return this.tx(async (c) => {
      const s = await this.owner(a, undefined, true, c);
      const parsed = ids.map(id);
      const result = await c.query(
        'UPDATE findi.auto_parts SET confirmed_at=now(),revision=revision+1 WHERE id=ANY($1::uuid[]) AND store_id=$2 AND stock>0',
        [parsed, s.id],
      );
      return { confirmed: result.rowCount };
    });
  }
  async saveProfile(a: Actor, input: any) {
    return this.tx(async (c) => {
      const s = await this.owner(a, undefined, true, c);
      requireFields(
        s.auto_revision === Number(input.revision),
        'El negocio cambió. Recarga antes de guardar.',
      );
      const status = input.status === 'pausado' ? 'pausado' : 'activo';
      requireFields(
        (s.auto_email_verified_at || s.auto_verified_at) &&
          s.auto_agreement_version === TERMS_VERSION,
        'Completa la verificación con Trovio.',
      );
      const name = s.business_name;
      const type = input.type ?? s.business_type;
      const city = s.city ?? s.commune;
      const commune = s.commune;
      const region = s.region;
      const address = s.auto_private.address ?? s.auto_profile.address ?? '';
      const location = s.auto_private.location ?? s.auto_profile.location ?? null;
      const point = input.location === undefined ? location : businessLocation(input.location);
      requireFields(
        Object.entries({ name, city, commune, region, address }).every(
          ([key, value]) => input[key] === undefined || input[key] === value,
        ) &&
          point?.latitude === location?.latitude &&
          point?.longitude === location?.longitude,
        'Para cambiar el nombre, la dirección o el GPS del negocio, contacta a Trovio.',
      );
      const publishLocation =
        input.publicAddress === undefined
          ? !!(s.auto_profile.address || s.auto_profile.location)
          : input.publicAddress === true;
      const requestedPhone = phone(input.phone);
      requireFields(
        name.length >= 2 && ['desarmaduria', 'repuestera', 'otros'].includes(type),
        'Completa el nombre y tipo de negocio.',
      );
      requireFields(requestedPhone, 'Indica el teléfono del negocio.');
      const profile = {
        ...s.auto_profile,
        address: publishLocation ? address : '',
        location: publishLocation ? location : null,
        link: businessLink(input.link ?? s.auto_profile.link),
        whatsapp:
          typeof input.whatsapp === 'boolean'
            ? input.whatsapp
            : s.auto_profile.whatsapp === true,
      };
      delete profile.brands;
      const privateData = { ...s.auto_private, address, location };
      delete privateData.pendingPhone;
      const responsibleName=input.responsibleName===undefined?s.auto_responsible_name:text(input.responsibleName,100);
      const responsibleRut=input.responsibleRut===undefined?s.auto_responsible_rut:rut(input.responsibleRut);
      if(input.responsibleName!==undefined)requireFields(responsibleName.length>=3,'Indica el nombre del responsable.');
      if(responsibleRut!==s.auto_responsible_rut)requireFields(!await this.one("SELECT 1 FROM findi.stores WHERE auto_responsible_rut=$1 AND id<>$2",[responsibleRut,s.id],c),'RUT ya registrado.');
      for(const field of ['description','hours','social'])if(input[field]!==undefined)profile[field]=field==='social'?businessLink(input[field]):text(input[field],field==='hours'?200:800);
      for(const field of ['pickup','delivery','shipping'])if(typeof input[field]==='boolean')profile[field]=input[field];
      const critical = type !== s.business_type || requestedPhone !== s.public_phone ||
        (profile.whatsapp && !s.auto_profile.whatsapp) ||
        responsibleName !== s.auto_responsible_name || responsibleRut !== s.auto_responsible_rut;
      const staged=!!(s.auto_verified_at||s.auto_private.pendingIdentity)&&critical;
      const proposal={name,type,city,commune,region,phone:requestedPhone,whatsapp:profile.whatsapp,address,location,publishLocation,responsibleName,responsibleRut};
      const changed=staged?JSON.stringify(Object.entries(proposal).sort())!==JSON.stringify(Object.entries(s.auto_private.pendingIdentity||{}).sort()):critical||!!s.auto_private.pendingIdentity;
      if(changed)await invalidate(c,s.id);
      if(staged){
        // Una revocación de consentimiento se aplica incluso durante la revisión.
        profile.whatsapp = profile.whatsapp && !!s.auto_profile.whatsapp;
        privateData.pendingIdentity=proposal;
      }else delete privateData.pendingIdentity;
      await c.query(
        `UPDATE findi.stores SET business_type=$2,public_phone=$3,auto_profile=$4,
           auto_private=$5,auto_status=$6,auto_revision=auto_revision+1,
           auto_responsible_name=$7,auto_responsible_rut=$8,
           auto_verified_at=CASE WHEN $9 THEN NULL ELSE auto_verified_at END
         WHERE id=$1`,
        [
          s.id, staged ? s.business_type : type, staged ? s.public_phone : requestedPhone,
          profile, privateData, status,
          staged ? s.auto_responsible_name : responsibleName,
          staged ? s.auto_responsible_rut : responsibleRut, changed,
        ],
      );
      await this.audit(
        a,
        'save_business_profile',
        s.id,
        requestedPhone !== s.public_phone
          ? 'Teléfono actualizado por el propietario'
          : '',
        c,
      );
      return { saved: true };
    });
  }
  async verifyMedia(
    c: Connection,
    actor: Actor,
    photoIds: string[],
    targetId: string,
    type: string,
  ) {
    for (const photoId of photoIds) {
      if (
        !(await this.one(
          'SELECT id FROM findi.auto_media WHERE id=$1 AND owner_id=$2 AND target_id=$3 AND target_type=$4 AND private',
          [photoId, actor.uid, targetId, type],
          c,
        ))
      )
        problem(
          'MEDIA_FORBIDDEN',
          'Una foto no pertenece a esta solicitud.',
          403,
        );
    }
  }
  async sendQuote(a: Actor, input: any) {
    if (!a.verified)
      problem(
        'EMAIL_UNVERIFIED',
        'Verifica tu correo para enviar la solicitud.',
        403,
      );
    const q = quoteInput(input);
    const fingerprint = hash(
      JSON.stringify({ ...q, storeIds: [...q.storeIds].sort() }),
    );
    return this.tx(async (c) => {
      await c.query('SELECT id FROM findi.users WHERE id=$1 FOR UPDATE', [
        a.uid,
      ]);
      const existing = await this.one(
        'SELECT id,buyer_id,request_hash FROM findi.auto_quotes WHERE id=$1',
        [q.id],
        c,
      );
      if (existing) {
        if (existing.buyer_id !== a.uid)
          problem(
            'QUOTE_CONFLICT',
            'Identificador de solicitud ya utilizado.',
            409,
          );
        if (existing.request_hash && existing.request_hash !== fingerprint)
          problem(
            'QUOTE_ALREADY_SENT',
            'Esta solicitud ya se registró con otro contenido. Consúltala antes de crear una nueva.',
            409,
          );
        return { id: existing.id, repeated: true };
      }
      const count = await this.one(
        "SELECT count(*)::int AS n FROM findi.auto_quotes WHERE buyer_id=$1 AND created_at>now()-interval '24 hours'",
        [a.uid],
        c,
      );
      if (count.n >= 5)
        problem(
          'QUOTE_RATE_LIMIT',
          'Alcanzaste cinco solicitudes en veinticuatro horas. Conservamos tu lista.',
          429,
        );
      const stores = (
        await c.query(
          `SELECT s.id,s.owner_id,u.email FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE s.id=ANY($1::text[]) AND ${this.eligible()} FOR SHARE OF s`,
          [q.storeIds],
        )
      ).rows;
      if (stores.length !== q.storeIds.length)
        problem(
          'RECIPIENT_UNAVAILABLE',
          'Un destinatario dejó de estar disponible. Revisa tu selección.',
          409,
        );
      for (const line of q.lines)
        await this.verifyMedia(c, a, line.photoIds, q.id, 'solicitud');
      await c.query(
        'INSERT INTO findi.auto_quotes(id,buyer_id,vehicle,contact,request_hash) VALUES($1,$2,$3,$4,$5)',
        [q.id, a.uid, q.vehicle, { ...q.contact, email: a.email }, fingerprint],
      );
      for (let i = 0; i < q.lines.length; i++)
        await c.query(
          'INSERT INTO findi.auto_quote_lines(id,quote_id,position,data) VALUES($1,$2,$3,$4)',
          [q.lines[i].id, q.id, i, q.lines[i]],
        );
      for (const s of stores) {
        const rid = randomUUID();
        await c.query(
          'INSERT INTO findi.auto_recipients(id,quote_id,store_id) VALUES($1,$2,$3)',
          [rid, q.id, s.id],
        );
        await this.notice(
          c,
          `quote:${q.id}:${s.id}`,
          s.email,
          'Tienes una nueva solicitud de repuestos en Trovio',
          {
            kind: 'quote',
            quoteId: q.id,
            path: `/mi-negocio/cotizaciones/${rid}`,
          },
        );
      }
      return { id: q.id, recipients: stores.length };
    });
  }
  async listQuotes(a: Actor) {
    return (
      await this.pool.query(
        "SELECT q.id,q.vehicle,q.state,q.created_at,q.expires_at,(SELECT count(*)::int FROM findi.auto_recipients r WHERE r.quote_id=q.id AND r.state<>'pendiente') AS responses,(SELECT count(*)::int FROM findi.auto_recipients r WHERE r.quote_id=q.id) AS recipients FROM findi.auto_quotes q WHERE buyer_id=$1 ORDER BY created_at DESC",
        [a.uid],
      )
    ).rows.map((q) => ({
      ...q,
      state:
        q.state === 'abierta' && new Date(q.expires_at).getTime() <= Date.now()
          ? 'vencida'
          : q.state,
    }));
  }
  async quote(a: Actor, quoteId: string, admin = false) {
    const q = await this.one(
      'SELECT * FROM findi.auto_quotes WHERE id=$1 AND (buyer_id=$2 OR $3)',
      [id(quoteId), a.uid, admin && a.admin],
    );
    if (!q) problem('QUOTE_NOT_FOUND', 'Solicitud no encontrada.', 404);
    const lines = (
      await this.pool.query(
        'SELECT * FROM findi.auto_quote_lines WHERE quote_id=$1 ORDER BY position',
        [q.id],
      )
    ).rows;
    const recipients = (
      await this.pool.query(
        'SELECT r.id,r.store_id,r.state,s.business_name,s.auto_status,s.public_phone,s.auto_profile FROM findi.auto_recipients r JOIN findi.stores s ON s.id=r.store_id WHERE r.quote_id=$1 ORDER BY s.business_name',
        [q.id],
      )
    ).rows;
    for (const r of recipients) {
      r.history = (
        await this.pool.query(
          'SELECT * FROM findi.auto_responses WHERE recipient_id=$1 ORDER BY revision DESC',
          [r.id],
        )
      ).rows;
      for (const response of r.history)
        response.summary = summarize(response, lines);
      r.current = r.history[0] || null;
      if (r.auto_status === 'suspendido') {
        r.public_phone = null;
        r.auto_profile = {};
        for (const response of r.history) {
          response.withdrawn = true;
          response.summary = {
            ...response.summary,
            valid: false,
            complete: false,
            total: null,
          };
        }
      }
    }
    const notices = (
      await this.pool.query(
        "SELECT state,count(*)::int AS count FROM findi.auto_outbox WHERE payload->>'quoteId'=$1 GROUP BY state",
        [q.id],
      )
    ).rows;
    return {
      ...q,
      state:
        q.state === 'abierta' && new Date(q.expires_at).getTime() <= Date.now()
          ? 'vencida'
          : q.state,
      lines,
      recipients,
      notices,
    };
  }
  async closeQuote(a: Actor, quoteId: string, input: any) {
    requireFields(
      ['cerrada', 'cancelada'].includes(input.state),
      'Elige cerrar o cancelar.',
    );
    return this.tx(async (c) => {
      const q = await this.one(
        'SELECT * FROM findi.auto_quotes WHERE id=$1 AND buyer_id=$2 FOR UPDATE',
        [id(quoteId), a.uid],
        c,
      );
      if (!q) problem('QUOTE_NOT_FOUND', 'Solicitud no encontrada.', 404);
      if (
        q.state !== 'abierta' ||
        new Date(q.expires_at).getTime() <= Date.now()
      )
        problem('QUOTE_CLOSED', 'La solicitud ya terminó.', 409);
      await c.query(
        'UPDATE findi.auto_quotes SET state=$2,closed_at=now(),contacted_store=$3 WHERE id=$1',
        [q.id, input.state, text(input.contactedStore, 160) || null],
      );
      await c.query(
        "UPDATE findi.auto_outbox SET state='cancelado' WHERE payload->>'quoteId'=$1 AND state IN ('pendiente','fallido')",
        [q.id],
      );
      return { closed: true };
    });
  }
  async inbox(a: Actor) {
    const s = await this.owner(a);
    return (
      await this.pool.query(
        'SELECT r.*,q.vehicle,q.state AS quote_state,q.created_at AS quote_created_at,q.expires_at FROM findi.auto_recipients r JOIN findi.auto_quotes q ON q.id=r.quote_id WHERE r.store_id=$1 ORDER BY q.created_at DESC',
        [s.id],
      )
    ).rows;
  }
  async received(a: Actor, recipientId: string, c: Connection = this.pool) {
    const r = await this.one(
      'SELECT r.*,q.vehicle,q.contact,q.state AS quote_state,q.expires_at,q.buyer_id FROM findi.auto_recipients r JOIN findi.auto_quotes q ON q.id=r.quote_id WHERE r.id=$1',
      [id(recipientId)],
      c,
    );
    if (!r) problem('RECIPIENT_NOT_FOUND', 'Solicitud no encontrada.', 404);
    const s = await this.owner(a, r.store_id, false, c);
    if (s.auto_status === 'suspendido')
      problem(
        'STORE_SUSPENDED',
        'Contacta a Trovio para revisar la suspensión.',
        403,
      );
    r.lines = (
      await c.query(
        'SELECT * FROM findi.auto_quote_lines WHERE quote_id=$1 ORDER BY position',
        [r.quote_id],
      )
    ).rows;
    r.responses = (
      await c.query(
        'SELECT * FROM findi.auto_responses WHERE recipient_id=$1 ORDER BY revision DESC',
        [r.id],
      )
    ).rows;
    return r;
  }
  async respond(a: Actor, recipientId: string, input: any, draft = false) {
    return this.tx(async (c) => {
      await c.query(
        'SELECT id FROM findi.auto_recipients WHERE id=$1 FOR UPDATE',
        [id(recipientId)],
      );
      const r = await this.received(a, recipientId, c);
      if (
        r.quote_state !== 'abierta' ||
        new Date(r.expires_at).getTime() <= Date.now()
      )
        problem(
          'QUOTE_CLOSED',
          'La consulta terminó y no admite nuevas respuestas.',
          409,
        );
      await this.owner(a, r.store_id, true, c);
      const response = responseInput(input, r.lines, draft);
      if (draft) {
        await c.query('UPDATE findi.auto_recipients SET draft=$2 WHERE id=$1', [
          r.id,
          response,
        ]);
        return { draft: true };
      }
      if ((r.responses[0]?.revision || 0) !== response.revision)
        problem(
          'REVISION_CONFLICT',
          'Existe una respuesta más reciente. Recarga antes de responder.',
          409,
        );
      for (const line of response.lines) {
        await this.verifyMedia(c, a, line.photoIds, r.id, 'respuesta');
        if (
          line.partId &&
          !(await this.one(
            'SELECT id FROM findi.auto_parts WHERE id=$1 AND store_id=$2',
            [line.partId, r.store_id],
            c,
          ))
        )
          problem('PART_FORBIDDEN', 'La pieza no pertenece al negocio.', 403);
      }
      const responseId = randomUUID(),
        revision = response.revision + 1;
      await c.query(
        "INSERT INTO findi.auto_responses(id,recipient_id,revision,data,expires_at) VALUES($1,$2,$3,$4,now()+$5*interval '1 hour')",
        [responseId, r.id, revision, response, response.validHours],
      );
      await c.query(
        'UPDATE findi.auto_recipients SET state=$2,draft=NULL WHERE id=$1',
        [
          r.id,
          response.lines.every((l: any) => l.state === 'no_disponible')
            ? 'sin_disponibilidad'
            : 'respondida',
        ],
      );
      await this.notice(
        c,
        `response:${responseId}`,
        r.contact.email,
        'Recibiste una respuesta a tu cotización en Trovio',
        {
          kind: 'response',
          quoteId: r.quote_id,
          path: `/mis-solicitudes/${r.quote_id}`,
        },
      );
      return { id: responseId, revision };
    });
  }
  async adminOverview(a: Actor,q:any={}) {
    if (!a.admin)
      problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    await this.audit(a, 'admin_overview', 'businesses');

    const now = Date.now();
    const month = new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      month: '2-digit',
      year: 'numeric',
    });
    const currentMonth = month.format(now);
    const parts = month.formatToParts(now);
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const index = Number(parts.find((p) => p.type === 'month')?.value) - 1;
    const labels = new Intl.DateTimeFormat('es-CL', {
      month: 'short',
      year: 'numeric',
      timeZone: 'America/Santiago',
    });
    const series = Array.from({ length: 12 }, (_, i) => {
      const date = Date.UTC(year, index - 11 + i, 15);
      return {
        key: month.format(date),
        label: labels.format(date),
        amount: 0,
        count: 0,
      };
    });
    const buckets = new Map(series.map((item) => [item.key, item]));
    const page=Math.max(0,parseInt(q.page)||0);
    const direction=q.desc==='1'?'DESC':'ASC';
    const stores:any[]=[];
    const counts:Record<string,number>=Object.create(null);
    const amounts:Record<string,number>=Object.create(null);
    const regions=new Set<string>();
    let storeTotal=0,matched=0,amount=0,collectedTotal=0;
    const normalize=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[. +()-]/g,'');
    const search=normalize(text(q.search,120));
    // Billing and verification depend on computed states. Fold bounded batches into global metrics.
    for(let start=0;;start+=200){
      const {rows}=await this.pool.query(`SELECT (SELECT count(DISTINCT user_id)::int FROM findi.auto_branch_members m WHERE m.store_id=s.id AND revoked_at IS NULL) AS member_count,(SELECT jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'suspended',b.suspended,'active',b.status='active' AND NOT b.suspended)) FROM findi.auto_branches b WHERE b.store_id=s.id) AS branches,s.auto_private->'subscription' AS contract,s.auto_private->'billingHistory' AS history,s.id,s.owner_id,s.business_name,s.business_type,s.region,s.commune,s.city,s.public_phone,s.auto_profile,(s.auto_private - 'subscription' - 'billingHistory') AS auto_private,s.auto_status,s.auto_verified_at,s.auto_email_verified_at,s.auto_responsible_name,s.auto_responsible_rut,s.auto_registration_method,s.auto_agreement_version,s.auto_revision,u.email AS owner_email FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE s.business_type IN ('desarmaduria','repuestera','otros') ORDER BY s.business_name ${direction},s.id ${direction} LIMIT 200 OFFSET $1`,[start]);
      if(!rows.length)break;
      const reviewFor=await directoryReviews(this,a,rows.map(r=>r.id));
      const summarize=({contract,history,...store}:any)=>{
        const sub: Subscription | undefined = contract;
        const periods = Object.values(sub?.periods ?? {});
        const ends = periods
          .filter((p) => ['approved', 'partial'].includes(p.state))
          .map((p) => Date.parse(p.until))
          .filter(Number.isFinite);
        const end = sub?.paidUntil
          ? Date.parse(sub.paidUntil)
          : Math.max(...ends);
        const plan = storeSellerPlan({...store.auto_private,subscription:sub});
        const paid = currentSellerPlan(sub).id !== 'gratis';
        let collected = 0;
        for (const item of [...(history ?? []), sub] as (
          Subscription | undefined
        )[]) {
          if (!item) continue;
          for (const period of Object.values(item.periods ?? {}))
            if (
              period.state === 'approved' &&
              Number.isFinite(period.debit) &&
              period.debit <= now &&
              Number.isFinite(item.amount)
            ) {
              const bucket = buckets.get(month.format(period.debit));
              if (!bucket) continue;
              bucket.amount += item.amount;
              bucket.count++;
              if (bucket.key === currentMonth) collected += item.amount;
            }
        }
        return {
          ...store,
          ...(!this.branchManagementEnabled ? {branches: [], member_count: undefined} : {}),
          ...reviewFor(store),
          founder: isFounder(store.auto_private),
          billing: {
            plan: plan.name,
            requested: entitlementPlans.find((p) => p.id === sub?.planId)?.name,
            amount: paid ? sub!.amount : 0,
            collected,
            until: Number.isFinite(end) ? new Date(end).toISOString() : null,
            soon: paid && end <= now + 7 * 86400000,
            overdue: Number.isFinite(end) && end <= now && !paid,
            expired: !!sub?.expiredAt,
            cancelled: sub?.status === 'cancelled' && !sub.expiredAt,
            pending: sub?.status === 'pending' || sub?.status === 'creating',
            review: !!sub && (needsSettlement(sub) || !!sub.legacyReview),
            status: sub?.status,
            next: sub?.nextPayment,
            payment: sub?.paymentState,
          },
        };
      };
      for(const row of rows){
        const r:any=summarize(row);
        const b=r.billing;
        storeTotal++;
        if(r.region)regions.add(r.region);
        const keys=[r.auto_status,r.business_type,b.plan,...Object.keys(b).filter(k=>b[k]===true)];
        if(b.amount>0)keys.push('paid');
        for(const key of keys)counts[key]=(counts[key]||0)+1;
        amounts[b.plan]=(amounts[b.plan]||0)+b.amount;
        amount+=b.amount;
        collectedTotal+=b.collected;
        if((q.account && q.account!==r.auto_status)||(q.kind && q.kind!==r.business_type)||
          (q.plan && q.plan!==b.plan)||(q.region && q.region!==r.region)||
          (q.verification && q.verification!==r.verificationStatus)||(q.filter && !keys.includes(q.filter))||
          (search && !normalize([r.business_name,r.owner_email,r.commune,r.city,r.region,r.auto_responsible_name,
            r.auto_responsible_rut,r.public_phone,r.auto_profile?.whatsapp,r.lastReview?.code].join('|')).includes(search)))continue;
        if(matched++>=page*20 && stores.length<20 && (!q.tab || q.tab==='stores'))stores.push(r);
      }
      if(rows.length<200)break;
    }
    return {
      ...(await this.one(`SELECT
         count(*) FILTER (WHERE status='revision' OR (status IN ('esperando','avisado') AND expires_at>now()))::int AS "pendingReviews",
         count(*) FILTER (WHERE submitted_at IS NOT NULL AND used_at IS NULL AND status IN ('avisado','expirado'))::int AS "submissionAlerts"
         FROM findi.store_reviews`)),
      asOf: new Date(now).toISOString(),
      pendingRatings: (await this.one(`SELECT count(*)::int AS total FROM findi.customer_reviews
        WHERE state='pendiente' OR (state='publicada' AND appeal IS NOT NULL AND resolved_at IS NULL)`)).total,
      support: await this.supportInbox(a, {summary:"1"}),
      series,
      stores,storeTotal,matched,counts,amounts,amount,collected:collectedTotal,regions:[...regions].sort(),
      ...(await this.one(`SELECT count(*)::int AS "reportTotal",count(*) FILTER(WHERE state='recibido')::int AS "pendingReports"
         FROM findi.auto_reports WHERE NOT (${supportFilter})`)),
      reports: q.tab && q.tab!=='reports'?[]:(
        await this.pool.query(
          `SELECT r.id,r.state,r.created_at,r.reporter_id,r.data - 'evidence' AS data,
            s.auto_status AS store_status FROM findi.auto_reports r
            LEFT JOIN findi.stores s ON s.id=r.data->>'storeId'
            WHERE NOT (${supportFilter}) ORDER BY (r.state='resuelto'),r.created_at DESC,r.id LIMIT 20 OFFSET $1`,
          [Math.max(0,parseInt(q.reportPage)||0)*20]
        )
      ).rows,
    };
  }
  async adminStore(a: Actor, storeId: string, input: any) {
    if (!a.admin)
      problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    return this.tx(async (c) => {
      const s = await this.owner(a, storeId, false, c);
      if ('founder' in input) {
        requireFields(typeof input.founder === 'boolean' && text(input.reason,600),'Indica el beneficio y el motivo.');
        await c.query("SELECT pg_advisory_xact_lock(hashtext('founder-program'))");
        const current = await this.one('SELECT auto_private,business_type,auto_status FROM findi.stores WHERE id=$1 FOR UPDATE',[s.id],c);
        if (input.founder === isFounder(current.auto_private)) return {saved:true};
        if (input.founder) {
          requireFields(current.business_type === 'desarmaduria' && current.auto_status === 'activo','El beneficio requiere una desarmaduría activa.');
          const sub = current.auto_private.subscription;
          if (sub && (sub.status !== 'cancelled' || currentSellerPlan(sub).id !== 'gratis' || needsSettlement(sub)))
            problem('BILLING_ALREADY_EXISTS','Resuelve primero la suscripción existente.',409);
          const {n} = await this.one("SELECT count(*)::int n FROM findi.stores WHERE jsonb_typeof(auto_private->'founderAt')='string'",[],c);
          if (n >= 20) problem('FOUNDER_LIMIT','Ya hay 20 negocios fundadores asignados.',409);
          await c.query(`UPDATE findi.stores SET auto_private=auto_private || jsonb_build_object('founderAt',now()::text,'founderWelcomePending',true),auto_revision=auto_revision+1 WHERE id=$1`,[s.id]);
        } else {
          await c.query("UPDATE findi.stores SET auto_private=auto_private-'founderAt'-'founderWelcomePending',auto_revision=auto_revision+1 WHERE id=$1",[s.id]);
        }
        await this.audit(a,input.founder?'grant_founder':'revoke_founder',s.id,input.reason,c);
        return {saved:true};
      }
      if (!this.branchManagementEnabled && input.branchId)
        problem('BRANCH_COMING_SOON', 'Sucursales y equipos estarán disponibles próximamente.', 403);
      if (input.branchId) {
        requireFields(
          typeof input.suspended === 'boolean' && text(input.reason, 600),
        );
        await c.query('SELECT id FROM findi.stores WHERE id=$1 FOR UPDATE', [
          s.id,
        ]);
        const row = await this.one(
          'UPDATE findi.auto_branches SET suspended=$3,revision=revision+1,updated_at=now() WHERE store_id=$1 AND id=$2 RETURNING id',
          [s.id, id(input.branchId), input.suspended],
          c,
        );
        if (!row)
          return problem('BRANCH_NOT_FOUND', 'Sucursal no encontrada.', 404);
        await this.audit(
          a,
          input.suspended ? 'suspend_branch' : 'resume_branch',
          row.id,
          s.id + ' ' + input.reason,
          c,
        );
        return { saved: true };
      }
      requireFields(
        ['activo', 'pausado', 'suspendido', 'pendiente_activacion'].includes(
          input.state,
        ) && text(input.reason, 600),
        'Indica el estado y el motivo.',
      );
      if (input.state === 'activo')
        requireFields(
          (s.auto_email_verified_at || s.auto_verified_at) &&
            s.auto_agreement_version === TERMS_VERSION,
          'El negocio debe completar la verificación y aceptación vigentes.',
        );
      // Apply only the moderation fields to the current row. The earlier read
      // may predate a committed billing claim or a seller profile update.
      await c.query(
        `UPDATE findi.stores SET auto_status=$2,
           auto_profile=CASE WHEN $3::boolean IS NULL THEN auto_profile
             ELSE jsonb_set(auto_profile,'{whatsapp}',to_jsonb($3::boolean)) END,
           auto_revision=auto_revision+1 WHERE id=$1`,
        [
          s.id,
          input.state,
          input.whatsapp===false?false:null,
        ],
      );
      if(input.state==='suspendido'){
        if (s.auto_status !== 'suspendido') await verificationMail(this, c, 'suspendido', s.id + '/' + s.auto_revision, s.owner_id);
        await invalidate(c,s.id);
        await c.query("UPDATE findi.stores SET auto_verified_at=NULL,auto_private=jsonb_set(auto_private,'{suspensionNotice}',to_jsonb($2::text)) WHERE id=$1",[s.id,text(input.reason,600)]);
      }
      await this.audit(a, 'admin_store', s.id, input.reason, c);
      return { saved: true };
    });
  }
  async report(a: Actor, input: any) {
    requireFields(
      text(input.message, 1200).length >= 10,
      'Describe el problema con al menos diez caracteres.',
    );
    let details: Record<string,unknown> = {resource:text(input.resource,200)};
    if(input.kind === 'fraud'){
      const {target,targetId,photos=[]}=input;
      requireFields(['piezas','autos','negocios'].includes(target) &&
        typeof targetId==='string' && targetId.length<=160 && targetId.length &&
        Array.isArray(photos) && photos.length<=3 && input.consent===true &&
        typeof input.message==='string' && input.message.length<=1200,
        'Revisa la denuncia y autoriza su revisión.');
      const item:any=target==='piezas'?await this.part(targetId):
        target==='autos'?await this.donor(targetId):await this.store(targetId);
      const store=target==='negocios'?item:item.store;
      const evidence:string[]=[];
      for(const photo of photos){
        requireFields(typeof photo==='string' && photo.length<=1250000 &&
          /^data:image\/(jpeg|png|webp);base64,/.test(photo),'Adjunta imágenes válidas.');
        const [header,encoded]=photo.split(',');
        const image=await prepareProductImage(Buffer.from(encoded,'base64'),header.slice(5,-7));
        requireFields(image.main.length<=900000,'Reduce el tamaño de la imagen.');
        evidence.push(image.main.toString('base64'));
      }
      details={kind:'fraud',resource:'/'+target+'/'+encodeURIComponent(item.id)+'/detalle',
        title:item.name || [item.make,item.model,item.year].join(' '),
        storeId:store.id,storeName:store.name,photoCount:evidence.length,evidence,consent:true};
    }
    const reportId = randomUUID();
    await this.pool.query(
      'INSERT INTO findi.auto_reports(id,reporter_id,data) VALUES($1,$2,$3)',
      [
        reportId,
        a.uid,
        {
          ...details,
          message: text(input.message, 1200),
          email: a.email,
        },
      ],
    );
    return { received: true };
  }
  async support(input: any) {
    const topic = input.topic ?? supportTopics[0];
    const message = typeof input.message === 'string' ? input.message.trim() : '';
    requireFields(input.consentVersion === legalVersion,
      'Autoriza el uso de los datos para responder tu solicitud.');
    requireFields(supportTopics.includes(topic), 'Selecciona el motivo de tu consulta.');
    requireFields(text(input.name, 100) && input.name.length <= 100 &&
      text(message, 1200).length >= 10 && message.length <= 1200,
      'Indica tu nombre y escribe entre 10 y 1.200 caracteres.');
    requireFields(typeof input.email === 'string' && input.email.length <= 160,
      'Revisa el correo de contacto.');
    const supportId = id(input.id);
    const data = {
      name: text(input.name, 100),
      email: email(input.email),
      message,
      topic,
      consentVersion: legalVersion,
      resource: input.kind === 'part' ? 'Solicitud de repuesto' : 'Soporte',
    };
    const saved = await this.one(
      'INSERT INTO findi.auto_reports(id,data) VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING id',
      [supportId, data],
    );
    if (!saved && !await this.one(
      'SELECT id FROM findi.auto_reports WHERE id=$1 AND reporter_id IS NULL AND data=$2::jsonb',
      [supportId, data],
    )) problem('SUPPORT_CONFLICT', 'Esta referencia ya se utilizó. Envía una nueva solicitud.', 409);
    return { reference: supportId.slice(0, 8).toUpperCase() };
  }
  async supportInbox(a: Actor, q: any) {
    if (!a.admin) problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    const page = Number(q.page ?? 1);
    const state = q.state ?? 'recibido';
    requireFields(Number.isSafeInteger(page) && page > 0 && page <= 1000000 &&
      ['recibido','resuelto'].includes(state));
    const search = text(q.q, 100).toLowerCase();
    const { pending } = await this.one(
      `SELECT count(*)::int pending FROM findi.auto_reports WHERE ${supportFilter} AND state='recibido'`,
    );
    if (q.summary === '1') return { pending };
    const rows = (await this.pool.query(
      `SELECT id,data,state,created_at FROM findi.auto_reports
       WHERE ${supportFilter} AND state=$1 AND ($2='' OR
        strpos(lower(concat_ws(' ', left(id::text,8),data->>'name',data->>'email',data->>'topic')),$2)>0)
       ORDER BY created_at DESC,id LIMIT 21 OFFSET $3`,
      [state,search,(page-1)*20],
    )).rows;
    return { pending, items: rows.slice(0,20), more: rows.length>20 };
  }
  async changeSupport(a: Actor, key: string, state: string) {
    if (!a.admin) problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    requireFields(['recibido','resuelto'].includes(state));
    return this.tx(async c=>{
      const row = await this.one(
        `UPDATE findi.auto_reports SET state=$2 WHERE id=$1 AND ${supportFilter} AND state<>$2 RETURNING id`,
        [id(key),state],c);
      if (!row) problem('SUPPORT_CHANGED','La solicitud cambió o ya no está disponible. Actualiza la bandeja.',409);
      await this.audit(a,state==='resuelto'?'resolve_support':'reopen_support',key,'',c);
      return { saved:true };
    });
  }
  async export(a: Actor) {
    return {
      account: await this.account(a),
      quotes: await Promise.all(
        (await this.listQuotes(a)).map((q) => this.quote(a, q.id)),
      ),
      ...((await this.one(
        "SELECT id FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera','otros')",
        [a.uid],
      ))
        ? { inventory: await this.inventory(a), received: await this.inbox(a) }
        : {}),
    };
  }
  async deletion(a: Actor) {
    await this.tx(async (c) => {
      const user = await this.one('SELECT processing_blocked FROM findi.users WHERE id=$1 FOR UPDATE', [a.uid], c);
      if (user?.processing_blocked && await this.one(
        "SELECT id FROM findi.auto_reports WHERE reporter_id=$1 AND data->>'kind'='account_deletion' AND state<>'resuelto' LIMIT 1",
        [a.uid], c,
      )) return;
      await c.query(
        'INSERT INTO findi.auto_reports(id,reporter_id,data) VALUES($1,$2,$3)',
        [
          randomUUID(),
          a.uid,
          {
            kind: 'account_deletion',
            resource: 'Solicitud de eliminación de cuenta',
            email: a.email,
            message:
              'El usuario solicita la eliminación de su cuenta y los datos asociados. Revisar información histórica, exportación y retención antes de resolver.',
          },
        ],
      );
      await c.query(
        "UPDATE findi.stores SET auto_status='pausado' WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera','otros') AND auto_status<>'suspendido'",
        [a.uid],
      );
      await this.audit(
        a,
        'account_deletion_requested',
        a.uid,
        'Solicitud de eliminación y exportación de datos',
        c,
      );
      await c.query(
        'UPDATE findi.auto_branch_members SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
        [a.uid],
      );
      await c.query(
        "UPDATE findi.auto_branch_invites SET status='revoked' WHERE (issuer=$1 OR email=lower($2)) AND status='pending'",
        [a.uid, a.email],
      );
      await c.query(
        'UPDATE findi.users SET processing_blocked=true WHERE id=$1',
        [a.uid],
      );
    });
    return {
      requested: true,
      message:
        'Tu cuenta quedó restringida y tus publicaciones se pausaron. Trovio atenderá la eliminación de datos y la información histórica mediante soporte.',
    };
  }
}
