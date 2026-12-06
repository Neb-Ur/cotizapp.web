import { randomUUID, createHmac } from 'node:crypto';
import type pg from 'pg';
import {
  TERMS_VERSION,
  businessInput,
  SITE,
  COMMUNES,
  MAKES,
  CONDITIONS,
  AutoError,
  text,
  id,
  vehicle,
  partInput,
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

export interface Actor {
  uid: string;
  email: string;
  verified: boolean;
  admin: boolean;
  profile: any;
  secondFactor?: string;
}
type Connection = Pick<pg.PoolClient, 'query'>;
export class AutoService {
  constructor(public pool: pg.Pool) {}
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
    return this.account(a);
  }
  async account(a: Actor) {
    if (a.verified) await this.activateRegisteredStore(a);
    const profile = await this.one(
      'SELECT id,role,name,account_status,processing_blocked,auto_terms_version FROM findi.users WHERE id=$1',
      [a.uid],
    );
    const store = await this.one(
      "SELECT id,business_name,business_type,auto_status,auto_registration_method,auto_verified_at FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera')",
      [a.uid],
    );
    return {
      uid: a.uid,
      email: a.email,
      verified: a.verified,
      admin: a.admin,
      name: profile?.name || '',
      accepted: profile?.auto_terms_version === TERMS_VERSION,
      status: profile?.account_status || 'nuevo',
      store: store || null,
    };
  }
  async activateRegisteredStore(a: Actor) {
    if (!a.verified) return;
    await this.tx(async (c) => {
      const updated = await c.query(
        `UPDATE findi.stores s SET auto_status='activo',auto_email_verified_at=now(),auto_revision=auto_revision+1 WHERE s.owner_id=$1 AND s.auto_registration_method='self_service' AND s.auto_status='pendiente_activacion' AND EXISTS(SELECT 1 FROM findi.users u WHERE u.id=s.owner_id AND u.account_status='activo' AND NOT u.processing_blocked AND u.auto_terms_version=$2) RETURNING s.id`,
        [a.uid, TERMS_VERSION],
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
        "SELECT * FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera') FOR UPDATE",
        [a.uid],
        c,
      );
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
        "SELECT id FROM findi.stores WHERE auto_responsible_rut=$1 AND business_type IN ('desarmaduria','repuestera')",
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
        pickup: 'Retiro coordinado en ' + data.commune,
        link: data.link,
        whatsapp: data.whatsapp,
        brands: [],
      };
      await c.query(
        `INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,city,public_phone,auto_status,auto_agreement_version,auto_profile,auto_private,auto_responsible_name,auto_responsible_rut,auto_email_verified_at,auto_registration_method) VALUES($1,$2,$3,$4,$5,'Santiago',$6,$7,$8,$9,$10,$11,$12,CASE WHEN $13 THEN now() ELSE NULL END,'self_service') ON CONFLICT(id) DO UPDATE SET business_name=EXCLUDED.business_name,business_type=EXCLUDED.business_type,commune=EXCLUDED.commune,public_phone=EXCLUDED.public_phone,auto_status=EXCLUDED.auto_status,auto_agreement_version=EXCLUDED.auto_agreement_version,auto_profile=EXCLUDED.auto_profile,auto_private=findi.stores.auto_private || EXCLUDED.auto_private,auto_responsible_name=EXCLUDED.auto_responsible_name,auto_responsible_rut=EXCLUDED.auto_responsible_rut,auto_email_verified_at=EXCLUDED.auto_email_verified_at,auto_registration_method='self_service',auto_revision=findi.stores.auto_revision+1`,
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
            registrationHash: fingerprint,
            businessTermsVersion: 'business-2026-12-05',
          },
          data.responsibleName,
          data.responsibleRut,
          a.verified,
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
  eligible(alias = 's') {
    return `${alias}.business_type IN ('desarmaduria','repuestera') AND ${alias}.auto_status='activo' AND (${alias}.auto_email_verified_at IS NOT NULL OR ${alias}.auto_verified_at IS NOT NULL) AND ${alias}.auto_agreement_version='${TERMS_VERSION}' AND EXISTS(SELECT 1 FROM findi.users u WHERE u.id=${alias}.owner_id AND u.account_status='activo' AND NOT u.processing_blocked)`;
  }
  publicStore(s: any) {
    return {
      id: s.id,
      name: s.business_name,
      type: s.business_type,
      commune: s.commune,
      phone: s.public_phone,
      verified: !!s.auto_verified_at,
      emailVerified: !!(s.auto_email_verified_at || s.auto_verified_at),
      profile: s.auto_profile,
      revision: s.auto_revision,
    };
  }
  async stores(query: any = {}) {
    const rows = (
      await this.pool.query(
        `SELECT s.* FROM findi.stores s WHERE ${this.eligible()} ORDER BY business_name,id`,
      )
    ).rows;
    const make = normalize(query.make);
    return rows
      .map((s) => this.publicStore(s))
      .filter((s) => !query.q || normalize(s.name).includes(normalize(query.q)))
      .map((s) => ({
        ...s,
        specialtyMatch:
          !make ||
          !(s.profile.brands || []).length ||
          (s.profile.brands || []).some((b: string) => normalize(b) === make),
      }));
  }
  async mediaFor(type: string, target: string, c: Connection = this.pool) {
    return (
      await c.query(
        'SELECT id,url,thumbnail_url FROM findi.auto_media WHERE target_type=$1 AND target_id=$2 AND NOT private ORDER BY created_at,id',
        [type, target],
      )
    ).rows;
  }
  async vehicleOptions() {
    return (
      await this.pool.query(
        'SELECT make,model FROM findi.auto_vehicle_models ORDER BY make,model',
      )
    ).rows;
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
      id: p.id,
      name: p.name,
      system: p.system,
      partNumber: p.part_number,
      price: p.price,
      stock: p.stock,
      condition: p.condition,
      state: p.state,
      availability: effectiveAvailability(p),
      confirmedAt: p.confirmed_at,
      details: {
        description: p.details.description || p.description,
        position: p.details.position,
        leadTime: p.details.leadTime,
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
      store: this.publicStore(p),
      media: p.public_media || (await this.mediaFor('pieza', p.id, c)),
      legacyPhoto: p.photo
        ? { url: p.photo.url, thumbnail_url: p.photo.thumbnailUrl }
        : null,
    };
  }
  partSelect() {
    return `SELECT p.*,(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'url',m.url,'thumbnail_url',m.thumbnail_url) ORDER BY m.created_at,m.id),'[]'::jsonb) FROM findi.auto_media m WHERE m.target_type='pieza' AND m.target_id=p.id AND NOT m.private) AS public_media,d.make,d.model,d.year,d.engine,s.id AS business_id,s.business_name,s.business_type,s.commune,s.public_phone,s.auto_profile,s.auto_revision,s.auto_verified_at,s.auto_email_verified_at FROM findi.auto_parts p LEFT JOIN findi.auto_donors d ON d.id=p.donor_id AND d.store_id=p.store_id JOIN findi.stores s ON s.id=p.store_id WHERE ${this.eligible()} AND p.state='publicado'`;
  }
  async catalog(q: any = {}) {
    const page = Math.max(1, Math.min(1000, Number(q.page) || 1));
    requireFields(Number.isInteger(page), 'Revisa la página.');
    const params: any[] = [];
    let sql =
      this.partSelect() + " AND p.stock>0 AND p.availability='disponible'";
    const add = (condition: string, val: any) => {
      params.push(val);
      sql += ' AND ' + condition.replaceAll('?', `$${params.length}`);
    };
    if (q.storeId) add('p.store_id=?', text(q.storeId, 160));
    if (q.donorId) add('p.donor_id=?::uuid', id(q.donorId));
    if (q.condition) {
      requireFields(CONDITIONS.includes(q.condition), 'Revisa la condición.');
      add('p.condition=?', q.condition);
    }
    if (q.commune) {
      requireFields(COMMUNES.includes(q.commune), 'Revisa la comuna.');
      add('s.commune=?', q.commune);
    }
    const normalizeSql = (v: string) => `findi.auto_normalize(${v})`;
    const combined = normalizeSql(
      "concat_ws(' ',p.name,p.part_number,p.details->>'description',p.vehicle_make,p.vehicle_model,p.vehicle_year)",
    );
    const terms = normalize(q.q)
      .replace(/farol/g, 'foco')
      .split(' ')
      .filter(Boolean)
      .slice(0, 12);
    for (const term of terms)
      add(
        `(strpos(replace(${combined},'farol','foco'),?)>0 OR lower(regexp_replace(p.part_number,'[^a-zA-Z0-9]','','g'))=regexp_replace(?::text,'[^a-z0-9]','','g'))`,
        term,
      );
    for (const key of ['make', 'model'])
      if (q[key])
        add(`${normalizeSql(`p.vehicle_${key}`)}=?`, normalize(q[key]));
    if (q.year) {
      const year = Number(q.year);
      requireFields(
        Number.isInteger(year) &&
          year >= 1886 &&
          year <= new Date().getFullYear() + 1,
        'Revisa el año.',
      );
      add('p.vehicle_year=?', year);
    }
    for (const key of ['minPrice', 'maxPrice'])
      if (q[key] !== undefined && q[key] !== '') {
        const price = Number(q[key]);
        requireFields(
          Number.isSafeInteger(price) && price >= 0 && price <= 2000000000,
          'Revisa el rango de precios.',
        );
        add(`p.price${key === 'minPrice' ? '>=' : '<='}?`, price);
      }
    requireFields(
      !q.minPrice || !q.maxPrice || Number(q.minPrice) <= Number(q.maxPrice),
      'El precio mínimo no puede superar al máximo.',
    );
    if (q.sort === 'price' || q.sort === 'price_desc')
      sql += ` ORDER BY p.price ${q.sort === 'price' ? 'ASC' : 'DESC'} NULLS LAST,p.id`;
    else {
      params.push(text(q.q, 80));
      const exact = `lower(regexp_replace(p.part_number,'[^a-zA-Z0-9]','','g'))=lower(regexp_replace($${params.length}::text,'[^a-zA-Z0-9]','','g'))`;
      sql += ` ORDER BY (${exact} AND p.part_number<>'') DESC,p.confirmed_at DESC,p.id`;
    }
    params.push((page - 1) * 24);
    sql += ` LIMIT 25 OFFSET $${params.length}`;
    const rows = (await this.pool.query(sql, params)).rows;
    const parts = await Promise.all(
      rows.slice(0, 24).map((p) =>
        this.publicPart({ ...p, id: p.id }, this.pool).then((x) => ({
          ...x,
          store: { ...x.store, id: p.business_id },
          match: q.year || q.make || q.model ? 'referencia' : null,
        })),
      ),
    );
    const donors = await this.donors(q);
    return { items: parts, hasMore: rows.length > 24, page, donors };
  }
  async donors(q: any = {}) {
    const rows = (
      await this.pool.query(
        `SELECT d.id,d.store_id,d.make,d.model,d.year,d.engine,s.business_name,s.commune,
        (SELECT coalesce(m.thumbnail_url,m.url) FROM findi.auto_media m WHERE m.target_type='auto' AND m.target_id=d.id AND NOT m.private ORDER BY m.created_at,m.id LIMIT 1) AS thumbnail_url,
        (SELECT count(*)::int FROM findi.auto_parts p WHERE p.donor_id=d.id AND p.state='publicado' AND p.stock>0) AS part_count FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id WHERE d.state='publicado' AND ${this.eligible()} ORDER BY d.updated_at DESC,d.id LIMIT 500`,
      )
    ).rows;
    const terms = normalize(
      [q.make, q.model, q.year, q.q].filter(Boolean).join(' '),
    )
      .split(' ')
      .filter(Boolean);
    return rows
      .filter(
        (d) =>
          (!q.storeId || d.store_id === q.storeId) &&
          (!q.commune || d.commune === q.commune) &&
          (!q.make || normalize(d.make) === normalize(q.make)) &&
          (!q.model || normalize(d.model) === normalize(q.model)) &&
          (!q.year || d.year === Number(q.year)) &&
          terms.every((t) =>
            normalize(`${d.make} ${d.model} ${d.year} ${d.engine}`).includes(t),
          ),
      )
      .slice(0, 24);
  }
  async part(partId: string) {
    const p = await this.one(this.partSelect() + ' AND p.id=$1', [id(partId)]);
    if (!p) problem('PART_NOT_FOUND', 'La pieza no está publicada.', 404);
    const result = await this.publicPart(p);
    result.store.id = p.business_id;
    return result;
  }
  async donor(donorId: string) {
    const d = await this.one(
      `SELECT d.*,s.* ,d.id AS donor_id FROM findi.auto_donors d JOIN findi.stores s ON s.id=d.store_id WHERE d.id=$1 AND d.state='publicado' AND ${this.eligible()}`,
      [id(donorId)],
    );
    if (!d) problem('DONOR_NOT_FOUND', 'El auto no está publicado.', 404);
    return {
      id: d.donor_id,
      make: d.make,
      model: d.model,
      year: d.year,
      engine: d.engine,
      details: d.details,
      store: this.publicStore(d),
      media: await this.mediaFor('auto', d.donor_id),
      parts: (
        await this.catalog({ storeId: d.store_id, donorId: d.donor_id })
      ).items.filter((p: any) => p.donor?.id === d.donor_id),
    };
  }
  async store(storeId: string) {
    const s = await this.one(
      `SELECT * FROM findi.stores s WHERE id=$1 AND ${this.eligible()}`,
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
      'SELECT s.*,u.account_status,u.processing_blocked FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE ' +
        (storeId ? 's.id=$1' : 's.owner_id=$1') +
        " AND s.business_type IN ('desarmaduria','repuestera')" +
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
    return s;
  }
  async inventory(a: Actor) {
    const s = await this.owner(a);
    const donors = (
      await this.pool.query(
        'SELECT * FROM findi.auto_donors WHERE store_id=$1 ORDER BY updated_at DESC,id',
        [s.id],
      )
    ).rows;
    const parts = (
      await this.pool.query(
        'SELECT * FROM findi.auto_parts WHERE store_id=$1 ORDER BY updated_at DESC,id',
        [s.id],
      )
    ).rows;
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
        ...this.publicStore(s),
        status: s.auto_status,
        verified: !!s.auto_verified_at,
        private: {
          ...s.auto_private,
          responsibleName: s.auto_responsible_name,
          responsibleRut: s.auto_responsible_rut,
        },
      },
      donors: await Promise.all(
        donors.map(async (d) => ({
          ...d,
          media: images('auto', d.id),
        })),
      ),
      parts: await Promise.all(
        parts.map(async (p) => ({
          ...p,
          media: images('pieza', p.id),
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
      car = { ...car, ...(await this.rememberVehicle(car, c)) };
      const details = {
        version: car.version,
        transmission: car.transmission,
        notes: text(input.notes, 1000),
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
      if (state === 'archivado' && input.archiveParts === true)
        await c.query(
          "UPDATE findi.auto_parts SET state='archivado',published=false,revision=revision+1 WHERE donor_id=$1 AND store_id=$2",
          [donorId, s.id],
        );
      await this.audit(a, 'save_auto', donorId, '', c);
      return { id: donorId };
    });
  }
  async saveParts(a: Actor, inputs: any[]) {
    requireFields(
      Array.isArray(inputs) && inputs.length > 0 && inputs.length <= 100,
      'Guarda entre una y cien piezas por lote.',
    );
    const seen = new Set();
    const parts = inputs.map((p) => {
      const parsed = partInput(p);
      requireFields(!seen.has(parsed.id), 'Pieza repetida en el lote.');
      seen.add(parsed.id);
      return parsed;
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
        if (p.donorId) {
          const donor = await this.one(
            'SELECT make,model,year FROM findi.auto_donors WHERE id=$1 AND store_id=$2',
            [p.donorId, s.id],
            c,
          );
          if (!donor)
            problem(
              'DONOR_FORBIDDEN',
              'El auto pertenece a otro negocio.',
              403,
            );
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
        await c.query(
          `INSERT INTO findi.auto_parts(id,store_id,donor_id,name,system,part_number,description,price,stock,condition,published,state,availability,details,vehicle_make,vehicle_model,vehicle_year) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT(id) DO UPDATE SET donor_id=$3,name=$4,system=$5,part_number=$6,description=$7,price=$8,stock=$9,condition=$10,published=$11,state=$12,availability=$13,details=$14,vehicle_make=$15,vehicle_model=$16,vehicle_year=$17,revision=findi.auto_parts.revision+1,confirmed_at=now(),updated_at=now()`,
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
      }
      await this.audit(a, 'save_parts', s.id, String(parts.length), c);
      return {
        saved: parts.length,
        published: parts.filter((p) => p.state === 'publicado').length,
        drafts: parts.filter((p) => p.state === 'borrador').length,
      };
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
      const profile = {
        ...s.auto_profile,
        hours: text(input.hours, 300),
        pickup: text(input.pickup, 400),
        brands: Array.isArray(input.brands)
          ? input.brands
              .map((b: any) => text(b, 80))
              .filter(Boolean)
              .slice(0, 50)
          : [],
      };
      const requestedPhone = phone(input.phone);
      const privateData = { ...s.auto_private };
      if (requestedPhone !== s.public_phone) {
        privateData.pendingPhone = requestedPhone;
        await this.audit(a, 'phone_change_requested', s.id, '', c);
      }
      await c.query(
        'UPDATE findi.stores SET auto_profile=$2,auto_private=$3,auto_status=$4,auto_revision=auto_revision+1 WHERE id=$1',
        [s.id, profile, privateData, status],
      );
      return { saved: true, phonePending: !!privateData.pendingPhone };
    });
  }
  async apply(input: any) {
    const applicationId = id(input.id);
    const data = {
      name: text(input.name, 160),
      type: input.type === 'repuestera' ? 'repuestera' : 'desarmaduria',
      commune: text(input.commune, 80),
      contactName: text(input.contactName, 100),
      email: email(input.email),
      phone: phone(input.phone),
      link: text(input.link, 300),
      brands: text(input.brands, 500),
    };
    requireFields(
      data.name &&
        data.contactName &&
        data.phone &&
        COMMUNES.includes(data.commune),
      'Completa los datos del negocio y su comuna de Santiago.',
    );
    if (input.website) return { received: true };
    await this.pool.query(
      'INSERT INTO findi.auto_applications(id,data,email) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',
      [applicationId, data, data.email],
    );
    return {
      received: true,
      reference: applicationId.slice(0, 8).toUpperCase(),
    };
  }
  signingKey() {
    const key = process.env['TROVIO_SIGNING_KEY'];
    if (!key)
      problem(
        'INVITATIONS_UNAVAILABLE',
        'Las invitaciones no están configuradas.',
        503,
      );
    return key!;
  }
  inviteToken(inv: any) {
    return `${inv.id}.${createHmac('sha256', this.signingKey())
      .update(inv.id + ':' + inv.email)
      .digest('base64url')}`;
  }
  async invite(c: Connection, app: any) {
    const invitation = { id: randomUUID(), email: app.email };
    const token = this.inviteToken(invitation);
    await c.query(
      'UPDATE findi.auto_invitations SET revoked_at=now() WHERE application_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL',
      [app.id],
    );
    await c.query(
      "INSERT INTO findi.auto_invitations(id,application_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days')",
      [invitation.id, app.id, app.email, hash(token)],
    );
    await this.notice(
      c,
      `invite:${invitation.id}`,
      app.email,
      'Tu negocio fue aprobado en Trovio',
      { kind: 'invitation', invitationId: invitation.id, path: '/invitacion' },
    );
    return {
      invitationId: invitation.id,
      invitationUrl: `${SITE}/invitacion?token=${encodeURIComponent(token)}`,
    };
  }
  async review(a: Actor, applicationId: string, input: any) {
    return this.tx(async (c) => {
      const app = await this.one(
        'SELECT * FROM findi.auto_applications WHERE id=$1 FOR UPDATE',
        [id(applicationId)],
        c,
      );
      if (!app)
        problem('APPLICATION_NOT_FOUND', 'Solicitud no encontrada.', 404);
      requireFields(
        [
          'en_revision',
          'informacion_pendiente',
          'aprobada',
          'rechazada',
        ].includes(input.state),
        'Elige un estado válido.',
      );
      const notes = text(input.notes, 1200),
        taxId = text(input.taxId, 30).replace(/[.\s]/g, '').toUpperCase(),
        evidence = text(input.evidence, 1200);
      if (input.state === 'aprobada') {
        requireFields(
          taxId && evidence,
          'Registra identificación comercial y evidencia de verificación.',
        );
        if (app.state === 'aprobada' && !input.reinvite)
          problem(
            'ALREADY_APPROVED',
            'La solicitud ya fue aprobada. Usa Reemitir invitación.',
            409,
          );
        const duplicate = await this.one(
          "SELECT id FROM findi.stores WHERE lower(tax_id)=lower($1) AND business_type IN ('desarmaduria','repuestera')",
          [taxId],
          c,
        );
        if (duplicate && !app.store_id)
          problem(
            'BUSINESS_EXISTS',
            'Ese negocio ya está registrado. Revisa su responsable.',
            409,
          );
      }
      await c.query(
        'UPDATE findi.auto_applications SET state=$2,notes=$3,tax_id=$4,evidence=$5,reviewed_by=$6,updated_at=now() WHERE id=$1',
        [
          app.id,
          input.state,
          notes,
          taxId || app.tax_id,
          evidence || app.evidence,
          a.uid,
        ],
      );
      await this.audit(a, 'review_business', app.id, notes, c);
      if (input.state !== 'aprobada')
        await c.query(
          'UPDATE findi.auto_invitations SET revoked_at=now() WHERE application_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL',
          [app.id],
        );
      if (input.state === 'aprobada')
        return this.invite(c, { ...app, tax_id: taxId });
      await this.notice(
        c,
        `review:${app.id}:${input.state}:${randomUUID()}`,
        app.email,
        'Actualización de tu solicitud de negocio en Trovio',
        {
          kind: 'application',
          message: notes || 'Tu solicitud cambió de estado.',
          path: '/contacto',
        },
      );
      return { saved: true };
    });
  }
  async invitationInfo(token: string) {
    const inv = await this.one(
      `SELECT i.*,a.data FROM findi.auto_invitations i JOIN findi.auto_applications a ON a.id=i.application_id WHERE a.state='aprobada' AND i.token_hash=$1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now()`,
      [hash(token)],
    );
    if (!inv)
      problem(
        'INVITATION_INVALID',
        'La invitación venció o ya fue utilizada. Contacta a Trovio para reemitirla.',
        410,
      );
    return {
      business: inv.data.name,
      emailHint: inv.email.replace(/^(.{2}).*(@.*)$/, '$1…$2'),
      type: inv.data.type,
    };
  }
  async acceptInvitation(a: Actor, input: any) {
    requireFields(
      a.verified,
      'Verifica tu correo antes de activar el negocio.',
    );
    requireFields(
      input.agreed === true && input.authority === true,
      'Acepta las condiciones y confirma tu representación.',
    );
    return this.tx(async (c) => {
      await c.query('SELECT id FROM findi.users WHERE id=$1 FOR UPDATE', [
        a.uid,
      ]);
      const inv = await this.one(
        'SELECT i.*,a.data,a.tax_id,a.store_id AS existing_store_id,a.state AS application_state FROM findi.auto_invitations i JOIN findi.auto_applications a ON a.id=i.application_id WHERE i.token_hash=$1 FOR UPDATE OF i',
        [hash(text(input.token, 300))],
        c,
      );
      if (
        !inv ||
        inv.accepted_at ||
        inv.revoked_at ||
        new Date(inv.expires_at).getTime() <= Date.now() ||
        inv.application_state !== 'aprobada'
      )
        problem(
          'INVITATION_INVALID',
          'La invitación venció o fue utilizada.',
          410,
        );
      if (a.email.toLowerCase() !== inv.email.toLowerCase())
        problem(
          'INVITATION_EMAIL',
          'Ingresa con el correo aprobado para este negocio.',
          403,
        );
      const existing = await this.one(
        "SELECT id,owner_id FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera')",
        [a.uid],
        c,
      );
      if (existing && existing.id !== inv.existing_store_id)
        problem('OWNER_HAS_STORE', 'Tu cuenta ya administra un negocio.', 409);
      if (
        inv.existing_store_id &&
        (!existing || existing.id !== inv.existing_store_id)
      )
        problem(
          'INVITATION_OWNER',
          'La invitación no corresponde al responsable actual.',
          403,
        );
      const address = text(input.address, 300),
        publicAddress = input.publicAddress === true ? address : '',
        pickup =
          text(input.pickup, 400) || `Retiro coordinado en ${inv.data.commune}`,
        contactPhone = phone(input.phone || inv.data.phone);
      requireFields(
        address && contactPhone,
        'Confirma dirección comercial y teléfono.',
      );
      const storeId = existing?.id || randomUUID();
      const profile = {
        address: publicAddress,
        pickup,
        hours: text(input.hours, 300),
        whatsapp: input.whatsapp === true,
        brands: Array.isArray(input.brands)
          ? input.brands.map((b: any) => text(b, 80)).slice(0, 50)
          : [],
      };
      if (existing)
        await c.query(
          "UPDATE findi.stores SET tax_id=$2,public_phone=$3,auto_status='activo',auto_verified_at=now(),auto_agreement_version=$4,auto_profile=$5,auto_private=$6,auto_revision=auto_revision+1 WHERE id=$1",
          [
            storeId,
            inv.tax_id,
            contactPhone,
            TERMS_VERSION,
            profile,
            { address },
          ],
        );
      else
        await c.query(
          `INSERT INTO findi.stores(id,owner_id,business_name,business_type,tax_id,commune,city,public_phone,auto_status,auto_verified_at,auto_agreement_version,auto_profile,auto_private) VALUES($1,$2,$3,$4,$5,$6,'Santiago',$7,'activo',now(),$8,$9,$10)`,
          [
            storeId,
            a.uid,
            inv.data.name,
            inv.data.type,
            inv.tax_id,
            inv.data.commune,
            contactPhone,
            TERMS_VERSION,
            profile,
            { address },
          ],
        );
      await c.query(
        'UPDATE findi.auto_invitations SET accepted_at=now() WHERE id=$1',
        [inv.id],
      );
      await c.query(
        'UPDATE findi.auto_applications SET store_id=$2 WHERE id=$1',
        [inv.application_id, storeId],
      );
      await this.audit(a, 'activate_business', storeId, '', c);
      return { storeId };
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
  async adminOverview(a: Actor) {
    await this.audit(a, 'admin_overview', 'businesses');
    return {
      stores: (
        await this.pool.query(
          "SELECT s.id,s.owner_id,s.business_name,s.business_type,s.commune,s.public_phone,s.auto_profile,s.auto_private,s.auto_status,s.auto_verified_at,s.auto_email_verified_at,s.auto_responsible_name,s.auto_responsible_rut,s.auto_registration_method,s.auto_agreement_version,s.auto_revision,u.email AS owner_email FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE s.business_type IN ('desarmaduria','repuestera') ORDER BY s.business_name",
        )
      ).rows,
      quotes: (
        await this.pool.query(
          "SELECT q.id,q.vehicle,q.state,q.created_at,q.expires_at,(SELECT count(*)::int FROM findi.auto_recipients r WHERE r.quote_id=q.id AND r.state<>'pendiente') AS responses FROM findi.auto_quotes q ORDER BY q.created_at DESC LIMIT 200",
        )
      ).rows,
      reports: (
        await this.pool.query(
          'SELECT * FROM findi.auto_reports ORDER BY created_at DESC LIMIT 100',
        )
      ).rows,
      outbox: (
        await this.pool.query(
          'SELECT id,event_key,state,attempts,last_error,created_at FROM findi.auto_outbox ORDER BY created_at DESC LIMIT 100',
        )
      ).rows,
    };
  }
  async adminStore(a: Actor, storeId: string, input: any) {
    if (!a.admin)
      problem('ADMIN_REQUIRED', 'Acceso administrativo requerido.', 403);
    return this.tx(async (c) => {
      const s = await this.owner(a, storeId, false, c);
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
      const profile = { ...s.auto_profile };
      if (typeof input.whatsapp === 'boolean')
        profile.whatsapp = input.whatsapp;
      const privateData = { ...s.auto_private };
      let nextPhone = s.public_phone;
      if (input.approvePhone === true && privateData.pendingPhone) {
        nextPhone = privateData.pendingPhone;
        delete privateData.pendingPhone;
      }
      await c.query(
        'UPDATE findi.stores SET auto_status=$2,public_phone=$3,auto_profile=$4,auto_private=$5,auto_revision=auto_revision+1 WHERE id=$1',
        [s.id, input.state, nextPhone, profile, privateData],
      );
      await this.audit(a, 'admin_store', s.id, input.reason, c);
      if (input.state === 'suspendido') {
        const quotes = (
          await c.query(
            "SELECT DISTINCT q.id,q.contact FROM findi.auto_quotes q JOIN findi.auto_recipients r ON r.quote_id=q.id WHERE r.store_id=$1 AND q.state='abierta'",
            [s.id],
          )
        ).rows;
        for (const q of quotes)
          await this.notice(
            c,
            `suspend:${s.id}:${q.id}:${randomUUID()}`,
            q.contact.email,
            'Cambió el estado de un negocio consultado en Trovio',
            {
              kind: 'suspension',
              quoteId: q.id,
              path: `/mis-solicitudes/${q.id}`,
            },
          );
      }
      return { saved: true };
    });
  }
  async report(a: Actor, input: any) {
    requireFields(
      text(input.message, 1200).length >= 10,
      'Describe el problema con al menos diez caracteres.',
    );
    const reportId = randomUUID();
    await this.pool.query(
      'INSERT INTO findi.auto_reports(id,reporter_id,data) VALUES($1,$2,$3)',
      [
        reportId,
        a.uid,
        {
          resource: text(input.resource, 200),
          message: text(input.message, 1200),
          email: a.email,
        },
      ],
    );
    return { received: true };
  }
  async support(input: any) {
    requireFields(
      text(input.name, 100) && text(input.message, 1200).length >= 10,
      'Indica tu nombre y un mensaje de al menos diez caracteres.',
    );
    const supportId = id(input.id);
    await this.pool.query(
      'INSERT INTO findi.auto_reports(id,data) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',
      [
        supportId,
        {
          name: text(input.name, 100),
          email: email(input.email),
          message: text(input.message, 1200),
          resource: 'Soporte',
        },
      ],
    );
    return { reference: supportId.slice(0, 8).toUpperCase() };
  }
  async prepareExisting(a: Actor, storeId: string) {
    return this.tx(async (c) => {
      const s = await this.owner(a, storeId, false, c);
      requireFields(
        !s.auto_verified_at,
        'El negocio ya completó verificación.',
      );
      const owner = await this.one(
        'SELECT email,name FROM findi.users WHERE id=$1',
        [s.owner_id],
        c,
      );
      const prior = await this.one(
        "SELECT id FROM findi.auto_applications WHERE store_id=$1 AND state<>'rechazada'",
        [s.id],
        c,
      );
      if (prior) return { id: prior.id };
      const applicationId = randomUUID();
      await c.query(
        "INSERT INTO findi.auto_applications(id,data,email,store_id,state) VALUES($1,$2,$3,$4,'en_revision')",
        [
          applicationId,
          {
            name: s.business_name,
            type: s.business_type,
            commune: s.commune,
            phone: s.public_phone,
            contactName: owner.name,
            email: owner.email,
          },
          owner.email,
          s.id,
        ],
      );
      await this.audit(a, 'prepare_verification', s.id, '', c);
      return { id: applicationId };
    });
  }
  async export(a: Actor) {
    return {
      account: await this.account(a),
      quotes: await Promise.all(
        (await this.listQuotes(a)).map((q) => this.quote(a, q.id)),
      ),
      applications: a.verified
        ? (
            await this.pool.query(
              'SELECT id,data,state,notes,created_at FROM findi.auto_applications WHERE lower(email)=lower($1)',
              [a.email],
            )
          ).rows
        : [],
      ...((await this.one(
        "SELECT id FROM findi.stores WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera')",
        [a.uid],
      ))
        ? { inventory: await this.inventory(a), received: await this.inbox(a) }
        : {}),
    };
  }
  async deletion(a: Actor) {
    await this.pool.query(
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
    await this.pool.query(
      "UPDATE findi.stores SET auto_status='pausado' WHERE owner_id=$1 AND business_type IN ('desarmaduria','repuestera') AND auto_status<>'suspendido'",
      [a.uid],
    );
    await this.audit(
      a,
      'account_deletion_requested',
      a.uid,
      'Solicitud de eliminación y exportación de datos',
    );
    await this.pool.query(
      'UPDATE findi.users SET processing_blocked=true WHERE id=$1',
      [a.uid],
    );
    return {
      requested: true,
      message:
        'Tu cuenta quedó restringida y tus publicaciones se pausaron. Trovio atenderá la eliminación de datos y la información histórica mediante soporte.',
    };
  }
}
