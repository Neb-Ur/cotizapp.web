import type { Pool } from 'pg';
import { FREE_AUTO_PARTS_LIMIT, type AutoDonorInput } from '../domain/auto-parts.js';

interface StoredPhoto { url: string; thumbnailUrl: string; storagePath: string; thumbnailPath: string; }
export class AutoCatalogError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) { super(message); }
}
const vehicleColumns = 'id, make, model, year, engine, internal_code AS "internalCode", revision';
const partColumns = `id, name, system, part_number AS "partNumber", description, price, stock, condition, published,
  photo->>'thumbnailUrl' AS "imageUrl"`;

export async function storeInventory(pool: Pool, storeId: string) {
  const { rows } = await pool.query(`
    SELECT ${vehicleColumns}, COALESCE((
      SELECT jsonb_agg(to_jsonb(part) ORDER BY part.name, part.id)
      FROM (SELECT ${partColumns} FROM findi.auto_parts p WHERE p.donor_id=d.id AND p.store_id=d.store_id) part
    ), '[]'::jsonb) AS parts
    FROM findi.auto_donors d WHERE d.store_id=$1 ORDER BY make, model, year DESC, id`, [storeId]);
  return rows;
}

export async function saveAutoDonor(pool: Pool, storeId: string, donor: AutoDonorInput): Promise<StoredPhoto[]> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const store = await client.query("SELECT id FROM findi.stores WHERE id=$1 AND business_type='desarmaduria' FOR UPDATE", [storeId]);
    if (!store.rowCount) throw new AutoCatalogError('AUTO_STORE_REQUIRED', 'El local debe estar registrado como desarmaduría.', 403);
    const current = await client.query('SELECT revision FROM findi.auto_donors WHERE id=$1 AND store_id=$2', [donor.id, storeId]);
    if ((current.rows[0]?.revision ?? 0) !== donor.revision) {
      throw new AutoCatalogError('AUTO_REVISION_CONFLICT', 'El vehículo cambió. Recarga el inventario antes de volver a guardar.', 409);
    }
    const total = await client.query('SELECT count(*)::int AS count FROM findi.auto_parts WHERE store_id=$1 AND donor_id<>$2', [storeId, donor.id]);
    if (total.rows[0].count + donor.parts.length > FREE_AUTO_PARTS_LIMIT) {
      throw new AutoCatalogError('AUTO_PARTS_LIMIT', 'Alcanzaste el límite de 100 repuestos del catálogo gratuito.', 409);
    }
    const vehicle = await client.query(`
      INSERT INTO findi.auto_donors(id,store_id,make,model,year,engine,internal_code) VALUES($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(id) DO UPDATE SET make=EXCLUDED.make, model=EXCLUDED.model, year=EXCLUDED.year,
        engine=EXCLUDED.engine, internal_code=EXCLUDED.internal_code, revision=auto_donors.revision+1
      WHERE auto_donors.store_id=EXCLUDED.store_id`,
    [donor.id, storeId, donor.make, donor.model, donor.year, donor.engine, donor.internalCode]);
    if (!vehicle.rowCount) throw new AutoCatalogError('AUTO_VEHICLE_CONFLICT', 'El identificador de este vehículo ya está en uso.', 409);

    const removed = await client.query<{photo: StoredPhoto | null}>(`
      DELETE FROM findi.auto_parts WHERE donor_id=$1 AND store_id=$2 AND NOT(id=ANY($3::uuid[])) RETURNING photo`,
    [donor.id, storeId, donor.parts.map(part => part.id)]);
    if (donor.parts.length) {
      const saved = await client.query(`
        INSERT INTO findi.auto_parts(id,store_id,donor_id,name,system,part_number,description,price,stock,condition,published)
        SELECT id,$1,$2,name,system,"partNumber",description,price,stock,condition,published
        FROM jsonb_to_recordset($3::jsonb) AS part(id uuid,name text,system text,"partNumber" text,description text,
          price int,stock int,condition text,published boolean)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,system=EXCLUDED.system,part_number=EXCLUDED.part_number,
          description=EXCLUDED.description,price=EXCLUDED.price,stock=EXCLUDED.stock,condition=EXCLUDED.condition,
          published=EXCLUDED.published,updated_at=now()
        WHERE auto_parts.donor_id=EXCLUDED.donor_id AND auto_parts.store_id=EXCLUDED.store_id`,
      [storeId, donor.id, JSON.stringify(donor.parts)]);
      if (saved.rowCount !== donor.parts.length) throw new AutoCatalogError('AUTO_PART_CONFLICT', 'Uno de los repuestos pertenece a otro vehículo.', 409);
    }
    await client.query('COMMIT');
    return removed.rows.flatMap(row => row.photo ? [row.photo] : []);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function replaceAutoPartPhoto(pool: Pool, storeId: string, partId: string, photo: StoredPhoto | null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query<{photo: StoredPhoto | null}>('SELECT photo FROM findi.auto_parts WHERE id=$1 AND store_id=$2 FOR UPDATE', [partId, storeId]);
    if (!current.rowCount) throw new AutoCatalogError('AUTO_PART_NOT_FOUND', 'No se encontró el repuesto.', 404);
    await client.query('UPDATE findi.auto_parts SET photo=$3 WHERE id=$1 AND store_id=$2', [partId, storeId, photo]);
    await client.query('COMMIT');
    return current.rows[0].photo;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function findAutoParts(pool: Pool, options: {
  terms: string[]; system: string; year: number | null; offset: number;
  agreementVersion: string; agreementHash: string;
}) {
  const normalized = String.raw`regexp_replace(normalize(lower(concat_ws(' ',a.name,a.part_number,d.make,d.model,d.year,d.engine)), NFD), U&'[\0300-\036F]', '', 'g')`;
  const { rows } = await pool.query(`
    SELECT a.id,a.name,a.system,a.part_number AS "partNumber",a.description,a.price,a.stock,a.condition,
      a.photo->>'thumbnailUrl' AS "imageUrl",a.photo->>'url' AS "photoUrl",
      d.make,d.model,d.year,d.engine,s.business_name AS "storeName",s.commune,s.city,s.public_phone AS phone
    FROM findi.auto_parts a
    JOIN findi.auto_donors d ON d.id=a.donor_id AND d.store_id=a.store_id
    JOIN findi.stores s ON s.id=a.store_id
    JOIN findi.users u ON u.id=s.owner_id
    WHERE a.published AND a.stock>0 AND s.business_type='desarmaduria' AND s.status='activo'
      AND s.agreement_status='vigente' AND s.agreement_version=$4 AND s.agreement_document_hash=$5
      AND u.account_status='activo' AND NOT u.processing_blocked
      AND ($2='' OR a.system=$2) AND ($3::smallint IS NULL OR d.year=$3)
      AND NOT EXISTS (SELECT 1 FROM unnest($1::text[]) AS terms(term) WHERE strpos(${normalized}, term)=0)
    ORDER BY a.updated_at DESC, a.id LIMIT 25 OFFSET $6`,
  [options.terms, options.system, options.year, options.agreementVersion, options.agreementHash, options.offset]);
  return { items: rows.slice(0, 24), hasMore: rows.length > 24 };
}
