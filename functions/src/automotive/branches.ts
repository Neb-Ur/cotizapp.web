import { randomBytes, randomUUID } from 'node:crypto';
import type { Actor, AutoService, Connection } from './service.js';
import {
  problem,
  requireFields,
  id,
  text,
  email,
  hash,
  partInput,
} from './domain.js';
import { storePlanSql } from './seller-plans.js';
import { storeSellerPlan } from './billing.js';
const denied = () =>
  problem('BRANCH_ACCESS', 'No tienes acceso a esta sucursal.', 403);
const stale = () =>
  problem(
    'BRANCH_CONFLICT',
    'Los datos cambiaron. Actualiza antes de guardar.',
    409,
  );
const paid = `(${storePlanSql}) IN ('fundador','business','crecimiento','profesional')`;
// Keep sold-out cards discoverable for restocking. Never expose an unpublished draft.
const shared = `p.donor_id IS NULL AND NOT p.globally_blocked AND EXISTS (
  SELECT FROM findi.auto_part_offers visible JOIN findi.auto_branches site
  ON site.id=visible.branch_id AND site.store_id=visible.store_id
  WHERE visible.part_id=p.id AND visible.store_id=p.store_id AND visible.state='publicado'
  AND site.status='active' AND NOT site.suspended)`;
const validRole = (role: string) =>
  requireFields(['encargado', 'analista', 'vendedor'].includes(role));
export async function branches(
  service: AutoService,
  a: Actor,
  action: string,
  input: any = {},
  connection?: Connection,
) {
  if (
    process.env['TROVIO_BRANCH_EDITS'] === 'off' &&
    ![
      'list',
      'contexts',
      'members',
      'stock',
      'metrics',
      'revoke',
      'cancel',
    ].includes(action)
  )
    return denied();
  if (!a.verified) return denied();
  if (!service.branchManagementEnabled) {
    if (action === 'contexts') return [];
    return problem('BRANCH_COMING_SOON', 'Sucursales y equipos estarán disponibles próximamente.', 403);
  }
  let quota: {store: string; before: number; limit: number} | undefined;
  const perform = async (c: Connection) => {
    const rows = async (sql: string, ...args: any[]) =>
      (await c.query(sql, args)).rows;
    const one = async (sql: string, ...args: any[]) =>
      (await rows(sql, ...args))[0];
    if (
      !(await one(
        "SELECT 1 FROM findi.users WHERE id=$1 AND account_status='activo' AND NOT processing_blocked",
        a.uid,
      ))
    )
      return denied();
    if (action === 'contexts')
      return rows(
        `SELECT s.id,s.business_name,b.id AS branch_id,b.name,
 CASE WHEN s.owner_id=$1 THEN 'central' ELSE m.role END AS role FROM findi.stores s
 JOIN findi.auto_branches b ON b.store_id=s.id LEFT JOIN findi.auto_branch_members m ON m.branch_id=b.id AND m.user_id=$1 AND m.revoked_at IS NULL
 WHERE ${service.eligible()} AND ${paid} AND (s.owner_id=$1 OR (m.user_id IS NOT NULL AND b.status='active' AND NOT b.suspended)) ORDER BY s.id,b.is_primary DESC,b.name`,
        a.uid,
      );
    const tokenHash = hash(text(input.token, 150));
    const store =
      action === 'accept'
        ? (
            await one(
              'SELECT store_id FROM findi.auto_branch_invites WHERE token_hash=$1',
              tokenHash,
            )
          )?.store_id
        : text(input.storeId, 160);
    const s = await one(
      `SELECT s.owner_id,s.auto_private FROM findi.stores s WHERE s.id=$1 AND ${service.eligible()} AND ${paid} FOR UPDATE`,
      store,
    );
    if (!s) return denied();
    const owner = s.owner_id === a.uid;
    const plan = storeSellerPlan(s.auto_private);
    if (plan.activeLimit !== null && !connection && ["piece","offers","movement","create","edit"].includes(action))
      quota = {store,limit:plan.activeLimit,before:await service.activeLooseCount(store,c)};
    const audit = async (resource: string, details: any) =>
      service.audit(
        a,
        'branch_' + action,
        resource,
        JSON.stringify({ store, ...details }),
        c,
      );
    // The store lock serializes reservations and acceptance across all its branches.
    const ensureSeat = async (branchId: string, recipient: string) => {
      if (await one(`SELECT 1 FROM findi.auto_branch_members m JOIN findi.users u ON u.id=m.user_id
          WHERE m.store_id=$1 AND m.branch_id=$2 AND m.revoked_at IS NULL AND lower(u.email)<>$3
          UNION ALL SELECT 1 FROM findi.auto_branch_invites i JOIN findi.auto_invite_roles r ON r.invite_id=i.id
          WHERE i.store_id=$1 AND r.branch_id=$2 AND i.status='pending' AND i.expires_at>now() AND i.email<>$3`,
          store,branchId,recipient))
        problem('BRANCH_SEAT_LIMIT','Esta sucursal ya tiene una persona o una invitación pendiente.',409);
    };
    if (action === 'accept') {
      const invite = await one(
        "UPDATE findi.auto_branch_invites SET status='accepted' WHERE store_id=$1 AND token_hash=$2 AND email=$3 AND status='pending' AND expires_at>now() AND issuer=$4 RETURNING id",
        store,
        tokenHash,
        a.email.trim().toLowerCase(),
        s.owner_id,
      );
      if (!invite || owner) return denied();
      const roles = await rows(
        'SELECT r.*,b.status,b.suspended FROM findi.auto_invite_roles r JOIN findi.auto_branches b ON b.id=r.branch_id WHERE invite_id=$1',
        invite.id,
      );
      if (
        !roles.length ||
        roles.some((r) => r.status !== 'active' || r.suspended)
      )
        return denied();
      for (const r of roles) await ensureSeat(r.branch_id, a.email.toLowerCase());
      for (const r of roles)
        await rows(
          'INSERT INTO findi.auto_branch_members(store_id,branch_id,user_id,role,granted_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(branch_id,user_id) DO UPDATE SET role=excluded.role,granted_by=excluded.granted_by,accepted_at=now(),revoked_at=NULL',
          store,
          r.branch_id,
          a.uid,
          r.role,
          s.owner_id,
        );
      await audit(invite.id, {});
      return { accepted: true };
    }
    const list = await rows(
      `SELECT b.*,m.role FROM findi.auto_branches b LEFT JOIN findi.auto_branch_members m ON m.branch_id=b.id AND m.user_id=$2 AND m.revoked_at IS NULL WHERE b.store_id=$1 ORDER BY b.id FOR UPDATE OF b`,
      store,
      a.uid,
    );
    const branch = list.find((b) => b.id === input.branchId);
    const role = owner
      ? 'central'
      : branch?.status === 'active' && !branch.suspended
        ? branch.role
        : null;
    if (!role) return denied();
    if (action === 'list')
      return owner ? list.map(b => ({ ...b, branchLimit: plan.branchLimit })) : [branch];
    if (action === 'members' && owner)
      return {
        members: await rows(
          'SELECT m.branch_id,m.user_id,m.role,u.email FROM findi.auto_branch_members m JOIN findi.users u ON u.id=m.user_id WHERE m.store_id=$1 AND revoked_at IS NULL',
          store,
        ),
        invites: await rows(
          "SELECT id,email,expires_at FROM findi.auto_branch_invites WHERE store_id=$1 AND status='pending'",
          store,
        ),
      };
    if (action === 'invite' && owner) {
      const recipient = email(input.email).toLowerCase(),
        token = randomBytes(32).toString('hex');
      requireFields(
        Array.isArray(input.roles) &&
          input.roles.length > 0 &&
          input.roles.length <= Math.max(plan.branchLimit, list.length) &&
          input.roles.every((r: any) => r && typeof r.branchId === 'string') &&
          new Set(input.roles.map((r: any) => r.branchId)).size ===
            input.roles.length,
      );
      await rows(
        "UPDATE findi.auto_branch_invites SET status='revoked' WHERE store_id=$1 AND email=$2 AND status='pending'",
        store,
        recipient,
      );
      const invite = await one(
        'INSERT INTO findi.auto_branch_invites(store_id,email,token_hash,issuer) VALUES($1,$2,$3,$4) RETURNING id',
        store,
        recipient,
        hash(token),
        a.uid,
      );
      for (const r of input.roles) {
        validRole(r.role);
        if (recipient === a.email.toLowerCase()) return denied();
        if (
          !list.some(
            (b) => b.id === r.branchId && !b.suspended && b.status === 'active',
          )
        )
          return denied();
        await ensureSeat(r.branchId, recipient);
        await rows(
          'INSERT INTO findi.auto_invite_roles VALUES($1,$2,$3,$4)',
          store,
          invite.id,
          r.branchId,
          r.role,
        );
      }
      await audit(invite.id, {
        roles: input.roles.map((r: any) => [r.branchId, r.role]),
      });
      return { id: invite.id, token };
    }
    if (action === 'cancel' && owner) {
      await rows(
        "UPDATE findi.auto_branch_invites SET status='revoked' WHERE store_id=$1 AND id=$2 AND status='pending'",
        store,
        id(input.inviteId),
      );
      await audit(input.inviteId, {});
      return { ok: true };
    }
    if (['revoke', 'role'].includes(action) && owner) {
      if (action === 'role') validRole(input.role);
      const member = await one(
        `UPDATE findi.auto_branch_members SET ${action === 'role' ? 'role=$4' : 'revoked_at=now()'} WHERE store_id=$1 AND branch_id=$2 AND user_id=$3 AND revoked_at IS NULL RETURNING user_id`,
        store,
        id(input.branchId),
        input.uid,
        ...(action === 'role' ? [input.role] : []),
      );
      if (!member) return denied();
      await rows(
        "UPDATE findi.auto_branch_invites SET status='revoked' WHERE store_id=$1 AND status='pending' AND email=(SELECT lower(email) FROM findi.users WHERE id=$2)",
        store,
        member.user_id,
      );
      await audit(input.branchId, {
        uid: member.user_id,
        role: action === 'role' ? input.role : null,
      });
      return { ok: true };
    }
    if (action === 'create' || action === 'edit') {
      if (action === 'create' && input.branchId) return denied();
      if (!owner && (action === 'create' || role !== 'encargado'))
        return denied();
      if (action === 'edit' && !branch) return denied();
      if (action === 'edit' && branch.revision !== input.revision)
        return stale();
      const status = owner
        ? (input.status ?? branch?.status ?? 'active')
        : branch.status;
      requireFields(
        ['active', 'paused', 'archived'].includes(status) &&
          (!branch?.is_primary || status === 'active'),
      );
      if (
        status === 'active' && branch?.status !== 'active' &&
        list.filter(
          (b) => (action === 'create' || b !== branch) && b.status === 'active',
        ).length >= plan.branchLimit
      )
        return problem('BRANCH_LIMIT', `Tu plan incluye ${plan.branchLimit} sucursales activas.`, 409);
      const linked = branch?.slug === 'principal';
      if (linked) {
        requireFields(
          ['name', 'address', 'city', 'commune', 'region'].every(
            key => input[key] === undefined || input[key] === branch[key],
          ),
          'Para cambiar el nombre o la dirección del negocio, contacta a Trovio.',
        );
        requireFields(
          ['phone', 'whatsapp', 'whatsapp_enabled'].every(
            key => input[key] === undefined || input[key] === branch[key],
          ),
          'Edita el teléfono y WhatsApp desde el perfil del negocio.',
        );
      }
      const value = { ...branch, ...input };
      const number = (v: any) => {
        const n = text(v, 30).replace(/^\+/, '');
        requireFields(/^[1-9]\d{7,14}$/.test(n));
        return n;
      };
      const name = owner && !linked ? text(value.name, 100) : branch.name;
      if (!linked) {
        requireFields(
          name && text(value.commune, 80) && text(value.city, 100).length >= 2,
        );
        await service.validateTerritory(value.commune, input.region, c);
      }
      const args = [
        store,
        name,
        linked ? branch.address : text(value.address, 200),
        value.commune,
        linked ? branch.city : text(value.city, 100),
        number(value.phone),
        value.whatsapp_enabled === true ? number(value.whatsapp) : null,
        value.whatsapp_enabled === true,
        text(value.hours, 200),
        status,
      ];
      const result =
        action === 'create'
          ? await one(
              'INSERT INTO findi.auto_branches(store_id,name,address,commune,city,phone,whatsapp,whatsapp_enabled,hours,status,slug) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
              ...args,
              randomUUID(),
            )
          : await one(
              'UPDATE findi.auto_branches SET name=$2,address=$3,commune=$4,city=$5,phone=$6,whatsapp=$7,whatsapp_enabled=$8,hours=$9,status=$10,revision=revision+1,updated_at=now() WHERE store_id=$1 AND id=$11 RETURNING *',
              ...args,
              branch.id,
            );
      if (owner && input.primary === true && !result.is_primary) {
        requireFields(!result.suspended && status === 'active');
        await rows(
          'UPDATE findi.auto_branches SET is_primary=false,revision=revision+1 WHERE store_id=$1 AND is_primary',
          store,
        );
        await rows(
          'UPDATE findi.auto_branches SET is_primary=true WHERE store_id=$1 AND id=$2',
          store,
          result.id,
        );
        await rows(
          `UPDATE findi.auto_parts p SET stock=coalesce(o.stock,0),availability=coalesce(o.availability,'vendida'),state=coalesce(o.state,'pausado'),confirmed_at=coalesce(o.confirmed_at,now()),revision=p.revision+1 FROM findi.auto_parts x LEFT JOIN findi.auto_part_offers o ON o.part_id=x.id AND o.branch_id=$2 WHERE x.store_id=$1 AND x.id=p.id`,
          store,
          result.id,
        );
        result.is_primary = true;
      }
      await audit(result.id, { status, primary: result.is_primary });
      return result;
    }
    if (action === 'metrics') {
      if (role === 'vendedor') return denied();
      return rows(
        `SELECT day::text,branch_id,sum(views)::int views,sum(calls)::int calls,sum(whatsapp)::int whatsapp FROM findi.auto_branch_daily WHERE store_id=$1 AND ($2::uuid IS NULL OR branch_id=$2) AND day BETWEEN (now() AT TIME ZONE 'America/Santiago')::date-${plan.statsDays-1} AND (now() AT TIME ZONE 'America/Santiago')::date GROUP BY day,branch_id ORDER BY day DESC`,
        store,
        owner ? null : branch.id,
      );
    }
    if (action === 'piece') {
      if (
        !branch ||
        branch.suspended ||
        branch.status !== 'active' ||
        role === 'analista'
      )
        return denied();
      const p = partInput({
        ...input.piece,
        id: input.piece?.id ?? randomUUID(),
        state: 'publicado',
        availability: 'disponible',
      });
      requireFields(
        !p.donorId &&
          p.vehicle.make &&
          p.vehicle.model &&
          p.vehicle.year &&
          Number.isInteger(input.piece.stock),
      );
      if (p.revision === 0) {
        const created = await one(
          `INSERT INTO findi.auto_parts(id,store_id,name,system,part_number,description,price,stock,condition,state,availability,details,vehicle_make,vehicle_model,vehicle_year,origin_branch)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT DO NOTHING RETURNING id`,
          p.id,
          store,
          p.name,
          p.system,
          p.partNumber,
          p.details.description,
          p.price,
          branch.is_primary ? p.stock : 0,
          p.condition,
          branch.is_primary ? 'publicado' : 'pausado',
          branch.is_primary ? 'disponible' : 'vendida',
          p.details,
          p.vehicle.make,
          p.vehicle.model,
          p.vehicle.year,
          owner ? null : branch.id,
        );
        if (!created) return stale();
        if (!branch.is_primary)
          await rows(
            "INSERT INTO findi.auto_part_offers(store_id,part_id,branch_id,stock,state,availability,confirmed_at,updated_by) VALUES($1,$2,$3,$4,'publicado','disponible',now(),$5)",
            store,
            p.id,
            branch.id,
            p.stock,
            a.uid,
          );
      } else {
        const current = await one(
          'SELECT * FROM findi.auto_parts WHERE store_id=$1 AND id=$2 FOR UPDATE',
          store,
          p.id,
        );
        if (!current || current.origin_branch !== branch.id) return denied();
        if (current.revision !== p.revision) return stale();
        await rows(
          'UPDATE findi.auto_parts SET name=$3,part_number=$4,description=$5,condition=$6,details=details||$7::jsonb,vehicle_make=$8,vehicle_model=$9,vehicle_year=$10,revision=revision+1,updated_at=now() WHERE store_id=$1 AND id=$2',
          store,
          p.id,
          p.name,
          p.partNumber,
          p.details.description,
          p.condition,
          { description: p.details.description, usage: p.details.usage ?? current.details.usage ?? '' },
          p.vehicle.make,
          p.vehicle.model,
          p.vehicle.year,
        );
      }
      await audit(p.id, { branch: branch.id, revision: p.revision });
      return { id: p.id };
    }
    if (action === 'stock') {
      if (role === 'analista' || (!owner && !branch)) return denied();
      return rows(
        `SELECT ${plan.photoLimit ?? 'NULL'}::int AS photo_limit,p.id,p.name,p.part_number,p.revision,p.price,p.featured_at,p.condition,p.description,p.details->>'usage' AS usage,p.origin_branch,p.globally_blocked,
 jsonb_build_object('make',p.vehicle_make,'model',p.vehicle_model,'year',p.vehicle_year) vehicle,
 (SELECT jsonb_agg(jsonb_build_object('id',m.id,'url',m.thumbnail_url)) FROM findi.auto_media m WHERE m.store_id=p.store_id AND m.target_id=p.id AND m.target_type='pieza' AND NOT m.private) photos,
 jsonb_agg(to_jsonb(o)-'updated_by' ORDER BY o.branch_id) FILTER(WHERE o.branch_id IS NOT NULL) offers FROM findi.auto_parts p LEFT JOIN findi.auto_part_offers o ON o.part_id=p.id AND ($2::uuid IS NULL OR o.branch_id=$2) WHERE p.store_id=$1 AND ($2::uuid IS NULL OR (o.branch_id IS NOT NULL AND (p.origin_branch IS NULL OR p.origin_branch=$2)) OR (${shared})) AND (p.name ILIKE $3 OR p.part_number ILIKE $3) AND ($4::uuid IS NULL OR p.id>$4)
 AND (($5::uuid IS NULL AND $6::text IS NULL) OR EXISTS(
 SELECT FROM findi.auto_part_offers local WHERE local.part_id=p.id AND local.store_id=$1
 AND ($2::uuid IS NULL OR local.branch_id=$2) AND ($5::uuid IS NULL OR local.branch_id=$5) AND ($6::text IS NULL OR local.state=$6)))
 GROUP BY p.id ORDER BY p.id LIMIT 25`,
        store,
        owner ? null : branch.id,
        '%' + text(input.q, 80) + '%',
        input.cursor ? id(input.cursor) : null,
        input.location ? id(input.location) : null,
        text(input.state, 20) || null,
      );
    }
    if (!['offers', 'movement'].includes(action) || role === 'analista')
      return denied();
    const part = await one(
      'SELECT * FROM findi.auto_parts WHERE store_id=$1 AND id=$2 FOR UPDATE',
      store,
      id(input.partId),
    );
    if (!part) return denied();
    const movement = action === 'movement';
    const edits = movement ? [input] : input.offers;
    requireFields(
      Array.isArray(edits) &&
        (edits.length || (owner && ('price' in input || 'blocked' in input))) &&
        edits.length <= Math.max(plan.branchLimit, list.length) &&
        edits.every((e: any) => e && typeof e.branchId === 'string') &&
        new Set(edits.map((e: any) => e.branchId)).size === edits.length,
    );
    if (
      !owner &&
      (Object.keys(input).some(
        (k) =>
          ![
            'storeId',
            'branchId',
            'partId',
            'revision',
            'offers',
            'requestId',
            'delta',
            'reason',
          ].includes(k),
      ) ||
        edits.some((e: any) => e.branchId !== branch.id))
    )
      return denied();
    if (
      !movement &&
      edits.some(
        (e: any) =>
          !e ||
          Object.keys(e).some(
            (k) =>
              ![
                'branchId',
                'revision',
                'priceMode',
                'priceOverrideClp',
                'state',
                'stock',
                'enabled',
              ].includes(k),
          ),
      )
    )
      return denied();
    if (!movement && part.revision !== input.revision) return stale();
    if (!movement && 'blocked' in input) {
      if (!owner || typeof input.blocked !== 'boolean') return denied();
      await rows(
        'UPDATE findi.auto_parts SET globally_blocked=$3,revision=revision+1 WHERE store_id=$1 AND id=$2 AND globally_blocked<>$3',
        store,
        part.id,
        input.blocked,
      );
    }
    if ('price' in input) {
      requireFields(
        owner &&
          !movement &&
          (input.price === null ||
            (Number.isInteger(input.price) &&
              input.price > 0 &&
              input.price <= 2000000000)),
      );
      await rows(
        'UPDATE findi.auto_parts SET price=$3,revision=revision+1 WHERE store_id=$1 AND id=$2',
        store,
        part.id,
        input.price,
      );
    }
    if (!edits.length)
      await audit(part.id, { base: input.price, blocked: input.blocked });
    for (const edit of edits) {
      const b = list.find((x) => x.id === edit.branchId);
      if (!b || b.suspended || b.status !== 'active') return denied();
      const old = await one(
        'SELECT * FROM findi.auto_part_offers WHERE store_id=$1 AND part_id=$2 AND branch_id=$3 FOR UPDATE',
        store,
        part.id,
        b.id,
      );
      if (
        !owner &&
        (!old || (part.origin_branch && part.origin_branch !== b.id)) &&
        !(await one(`SELECT 1 FROM findi.auto_parts p WHERE p.store_id=$1 AND p.id=$2 AND ${shared}`,store,part.id))
      )
        return denied();
      if (
        part.origin_branch &&
        b.id !== part.origin_branch &&
        (!old || edit.stock > 0 || edit.state === 'publicado')
      )
        await rows(
          'UPDATE findi.auto_parts SET origin_branch=NULL,revision=revision+1 WHERE store_id=$1 AND id=$2 AND origin_branch IS NOT NULL',
          store,
          part.id,
        );
      if (movement) {
        if (!old) return denied();
        const previous = await one(
          'SELECT * FROM findi.auto_movements WHERE part_id=$1 AND branch_id=$2 AND request_id=$3',
          part.id,
          b.id,
          id(input.requestId),
        );
        if (previous) {
          if (
            previous.actor !== a.uid ||
            previous.delta !== input.delta ||
            previous.reason !== input.reason
          )
            return stale();
          return { balance: previous.balance };
        }
        requireFields(
          Number.isInteger(input.delta) &&
            input.delta !== 0 &&
            ['venta', 'ajuste'].includes(input.reason) &&
            (input.reason !== 'venta' || input.delta < 0),
        );
      }
      if ((old?.revision ?? 0) !== edit.revision) return stale();
      const stock = movement ? old.stock + input.delta : edit.stock;
      const mode = movement ? old.price_mode : edit.priceMode,
        price = movement
          ? old.price_override_clp
          : (edit.priceOverrideClp ?? null),
        state = movement ? old.state : edit.state;
      requireFields(
        Number.isInteger(stock) &&
          stock >= 0 &&
          stock <= 99999 &&
          ['inherit', 'fixed', 'quote'].includes(mode) &&
          (mode === 'fixed'
            ? Number.isInteger(price) && price > 0 && price <= 2000000000
            : price === null) &&
          ['publicado', 'borrador', 'archivado', 'pausado'].includes(state),
      );
      if (state === 'publicado')
        requireFields(
          part.name &&
            part.vehicle_make &&
            part.vehicle_model &&
            part.vehicle_year,
        );
      if (part.donor_id && stock > 0)
        requireFields(
          stock === 1 &&
            !(await one(
              'SELECT 1 FROM findi.auto_part_offers WHERE part_id=$1 AND branch_id<>$2 AND stock>0',
              part.id,
              b.id,
            )),
          'Esta pieza de despiece solo puede tener una unidad en una sede.',
        );
      const offer = await one(
        `INSERT INTO findi.auto_part_offers(store_id,part_id,branch_id,stock,availability,state,price_mode,price_override_clp,confirmed_at,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),$9) ON CONFLICT(part_id,branch_id) DO UPDATE SET stock=excluded.stock,availability=excluded.availability,state=excluded.state,price_mode=excluded.price_mode,price_override_clp=excluded.price_override_clp,confirmed_at=now(),updated_at=now(),updated_by=$9,revision=auto_part_offers.revision+1 RETURNING *`,
        store,
        part.id,
        b.id,
        stock,
        stock ? 'disponible' : 'vendida',
        state,
        mode,
        price,
        a.uid,
      );
      if (b.is_primary)
        await rows(
          'UPDATE findi.auto_parts SET stock=$3,state=$4,availability=$5,confirmed_at=$6,revision=revision+1 WHERE store_id=$1 AND id=$2',
          store,
          part.id,
          stock,
          state,
          offer.availability,
          offer.confirmed_at,
        );
      if (movement)
        await rows(
          'INSERT INTO findi.auto_movements(store_id,part_id,branch_id,request_id,actor,reason,delta,balance) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          store,
          part.id,
          b.id,
          input.requestId,
          a.uid,
          input.reason,
          input.delta,
          stock,
        );
      await audit(part.id, {
        branch: b.id,
        stock,
        state,
        mode,
        price,
        base: input.price,
        blocked: input.blocked,
      });
      if (movement) return { balance: stock };
    }
    return { saved: true };
  };
  return connection ? perform(connection) : service.tx(async c => {
    const result = await perform(c);
    if (quota) await service.enforceSharedQuota(quota.store,quota.before,c,quota.limit);
    return result;
  });
}
