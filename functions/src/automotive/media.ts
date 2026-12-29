import { storeSellerPlan } from './billing.js';
import { randomUUID } from 'node:crypto';
import { AutoService, type Actor } from './service.js';
import { id, problem, requireFields } from './domain.js';
import {
  prepareProductImage,
  uploadProductImage,
  imageStorageConfig,
} from '../services/image-storage.service.js';

export class AutoMedia {
  constructor(private service: AutoService) {}
  private async pieceStore(
    a: Actor,
    target: string,
    c: Parameters<AutoService['one']>[2] = this.service.pool,
  ) {
    if (!a.verified)
      return problem('EMAIL_UNVERIFIED', 'Verifica tu correo.', 403);
    const s = await this.service.one(
      `SELECT s.* FROM findi.stores s JOIN findi.auto_parts p ON p.store_id=s.id JOIN findi.users u ON u.id=s.owner_id
    WHERE p.id=$1 AND u.account_status='activo' AND NOT u.processing_blocked AND s.auto_status<>'suspendido' FOR UPDATE OF s`,
      [target],
      c,
    );
    if (!s)
      return problem(
        'MEDIA_TARGET',
        'Guarda el elemento antes de subir fotos.',
        404,
      );
    if (s.owner_id !== a.uid) {
      if (
        !this.service.branchManagementEnabled ||
        s.auto_status !== 'activo' ||
        storeSellerPlan(s.auto_private).branchLimit <= 1 ||
        !(await this.service.one(
          `SELECT 1 FROM findi.auto_parts p
       JOIN findi.auto_branches b ON b.id=p.origin_branch AND b.store_id=p.store_id JOIN findi.auto_branch_members m ON m.branch_id=b.id
       WHERE p.id=$1 AND p.store_id=$2 AND m.user_id=$3 AND m.revoked_at IS NULL AND m.role IN ('vendedor','encargado')
       AND b.status='active' AND NOT b.suspended`,
          [target, s.id, a.uid],
          c,
        ))
      )
        return problem('MEDIA_FORBIDDEN', 'No puedes editar estas fotos.', 403);
    }
    return s;
  }
  async canWrite(a: Actor, type: string, target: string) {
    id(target);
    if (type === 'pieza') return (await this.pieceStore(a, target)).id;
    if (type === 'auto') {
      const s = await this.service.owner(a, undefined, true);
      const table = type === 'auto' ? 'auto_donors' : 'auto_parts';
      if (
        !(await this.service.one(
          `SELECT id FROM findi.${table} WHERE id=$1 AND store_id=$2`,
          [target, s.id],
        ))
      )
        problem(
          'MEDIA_TARGET',
          'Guarda el elemento antes de subir fotos.',
          404,
        );
      return s.id;
    }
    if (type === 'solicitud') {
      const q = await this.service.one(
        'SELECT buyer_id,state FROM findi.auto_quotes WHERE id=$1',
        [target],
      );
      if (q && (q.buyer_id !== a.uid || q.state !== 'abierta'))
        problem(
          'MEDIA_FORBIDDEN',
          'La solicitud no permite nuevas fotos.',
          403,
        );
      if (q)
        problem(
          'QUOTE_IMMUTABLE',
          'La solicitud enviada conserva sus fotos originales.',
          409,
        );
      return null;
    }
    if (type === 'respuesta') {
      const r = await this.service.received(a, target);
      await this.service.owner(a, r.store_id, true);
      if (
        r.quote_state !== 'abierta' ||
        new Date(r.expires_at).getTime() <= Date.now()
      )
        problem('QUOTE_CLOSED', 'La consulta terminó.', 409);
      return r.store_id;
    }
    return problem('MEDIA_TYPE', 'Tipo de imagen no válido.');
  }
  async upload(
    a: Actor,
    type: string,
    target: string,
    mediaId: string,
    body: Buffer,
    contentType: string,
  ) {
    id(mediaId);
    const storeId = await this.canWrite(a, type, target);
    const prior = await this.service.one(
      'SELECT id,owner_id,target_type,target_id,url,thumbnail_url FROM findi.auto_media WHERE id=$1',
      [mediaId],
    );
    if (prior) {
      if (prior.owner_id !== a.uid)
        problem('MEDIA_FORBIDDEN', 'La imagen pertenece a otra cuenta.', 403);
      if (prior.target_type !== type || prior.target_id !== target)
        problem(
          'MEDIA_ID_CONFLICT',
          'Ese identificador ya pertenece a otra fotografía.',
          409,
        );
      return this.dto(prior);
    }
    const privateImage = type === 'solicitud' || type === 'respuesta';
    // Serialize a target's quota across concurrent uploads and clean R2 if the SQL transaction fails.
    let uploaded: any;
    try {
      return await this.service.tx(async (c) => {
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `${type}:${target}`,
        ]);
        let limit: number | null = type === 'respuesta' ? 30 : 3;
        if (type === 'pieza') {
          const store = await this.pieceStore(a, target, c);
          const part = await this.service.one(
            'SELECT id FROM findi.auto_parts WHERE store_id=$1 AND id=$2',
            [store.id, target],
            c,
          );
          requireFields(
            store.id === storeId && !!part,
            'La pieza ya no está disponible.',
          );
          limit = storeSellerPlan(store.auto_private).photoLimit;
        }
        if (type === 'auto') {
          const store = await this.service.owner(a,undefined,true,c);
          if (storeSellerPlan(store.auto_private).id === 'fundador') limit = null;
        }
        await c.query('SELECT id FROM findi.users WHERE id=$1 FOR UPDATE', [
          a.uid,
        ]);
        const daily = await this.service.one(
          "SELECT count(*)::int AS n FROM findi.auto_media WHERE owner_id=$1 AND private=$2 AND created_at>now()-interval '24 hours'",
          [a.uid, privateImage],
          c,
        );
        if (daily.n >= (privateImage ? 120 : 300))
          problem(
            'MEDIA_RATE_LIMIT',
            'Alcanzaste el límite diario de fotografías. Conserva los cambios e intenta más tarde.',
            429,
          );
        const duplicate = await this.service.one(
          'SELECT * FROM findi.auto_media WHERE id=$1',
          [mediaId],
          c,
        );
        if (duplicate) {
          requireFields(duplicate.owner_id === a.uid);
          if (duplicate.target_type !== type || duplicate.target_id !== target)
            problem(
              'MEDIA_ID_CONFLICT',
              'Ese identificador ya pertenece a otra fotografía.',
              409,
            );
          return this.dto(duplicate);
        }
        const count = await this.service.one(
          'SELECT count(*)::int AS n FROM findi.auto_media WHERE target_type=$1 AND target_id=$2',
          [type, target],
          c,
        );
        requireFields(limit === null || count.n < limit, 'Se alcanzó el máximo de fotografías.');
        if (privateImage) {
          const image = await prepareProductImage(body, contentType);
          requireFields(
            image.main.length <= 1500000,
            'La imagen procesada es demasiado grande.',
          );
          await c.query(
            'INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,content) VALUES($1,$2,$3,$4,$5,true,$6)',
            [mediaId, a.uid, storeId, type, target, image.main],
          );
          return {
            id: mediaId,
            url: `/api/auto/media/${mediaId}`,
            thumbnail_url: `/api/auto/media/${mediaId}`,
          };
        }
        uploaded = await uploadProductImage(
          body,
          contentType,
          `automotriz/${storeId}/${type}/${target}`,
        );
        await c.query(
          'INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url,storage_path,thumbnail_path) VALUES($1,$2,$3,$4,$5,false,$6,$7,$8,$9)',
          [
            mediaId,
            a.uid,
            storeId,
            type,
            target,
            uploaded.storageImageUrl,
            uploaded.thumbnailImageUrl,
            uploaded.storageImagePath,
            uploaded.thumbnailImagePath,
          ],
        );
        return {
          id: mediaId,
          url: uploaded.storageImageUrl,
          thumbnail_url: uploaded.thumbnailImageUrl,
        };
      });
    } catch (e) {
      if (uploaded)
        await this.enqueueCleanup(
          uploaded.storageImagePath,
          uploaded.thumbnailImagePath,
        );
      throw e;
    }
  }
  dto(m: any) {
    return {
      id: m.id,
      url: m.url || `/api/auto/media/${m.id}`,
      thumbnail_url: m.thumbnail_url || `/api/auto/media/${m.id}`,
    };
  }
  async privateImage(a: Actor, mediaId: string) {
    const m = await this.service.one(
      'SELECT * FROM findi.auto_media WHERE id=$1 AND private',
      [id(mediaId)],
    );
    if (!m) problem('MEDIA_NOT_FOUND', 'Imagen no encontrada.', 404);
    if (m.owner_id === a.uid) return Buffer.from(m.content);
    if (a.admin) {
      await this.service.audit(a, 'read_private_media', m.id);
      return Buffer.from(m.content);
    }
    const quoteId =
      m.target_type === 'solicitud'
        ? m.target_id
        : (
            await this.service.one(
              'SELECT quote_id FROM findi.auto_recipients WHERE id=$1',
              [m.target_id],
            )
          )?.quote_id;
    const allowed =
      quoteId &&
      (await this.service.one(
        "SELECT q.id FROM findi.auto_quotes q WHERE q.id=$1 AND (q.buyer_id=$2 OR ($3::boolean AND EXISTS(SELECT 1 FROM findi.auto_recipients r JOIN findi.stores s ON s.id=r.store_id WHERE r.quote_id=q.id AND s.owner_id=$2 AND s.auto_status<>'suspendido')))",
        [quoteId, a.uid, m.target_type === 'solicitud'],
      ));
    if (!allowed)
      problem('MEDIA_FORBIDDEN', 'No puedes acceder a esta imagen.', 403);
    return Buffer.from(m.content);
  }
  async enqueueCleanup(
    main: string,
    thumb: string,
    c: any = this.service.pool,
  ) {
    await c.query(
      "INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES($1,'','', $2) ON CONFLICT(event_key) DO NOTHING",
      [`cleanup:${main}`, { kind: 'cleanup', paths: [main, thumb] }],
    );
  }
  async remove(a: Actor, mediaId: string) {
    return this.service.tx(async (c) => {
      const m = await this.service.one(
        'SELECT * FROM findi.auto_media WHERE id=$1 FOR UPDATE',
        [id(mediaId)],
        c,
      );
      if (!m) problem('MEDIA_NOT_FOUND', 'Imagen no encontrada.', 404);
      if (m.target_type === 'pieza' && !m.private) {
        const store = await this.pieceStore(a, m.target_id, c);
        requireFields(store.id === m.store_id);
      } else {
        if (m.owner_id !== a.uid && !a.admin)
          problem('MEDIA_FORBIDDEN', 'No puedes retirar esta imagen.', 403);
        await this.canWrite(a, m.target_type, m.target_id);
      }
      if (m.private && m.target_type === 'respuesta') {
        const used = await this.service.one(
          'SELECT id FROM findi.auto_responses WHERE data::text LIKE $1 LIMIT 1',
          [`%${m.id}%`],
          c,
        );
        if (used)
          problem(
            'MEDIA_IMMUTABLE',
            'La foto forma parte de una respuesta ya enviada.',
            409,
          );
      }
      if (!m.private)
        await this.enqueueCleanup(m.storage_path, m.thumbnail_path, c);
      await c.query('DELETE FROM findi.auto_media WHERE id=$1', [m.id]);
      return { removed: true };
    });
  }
}
export async function cleanupObjects(paths: string[]) {
  const config = imageStorageConfig();
  requireFields(config.configured, 'Almacenamiento no configurado.');
  requireFields(
    paths.length === 2 &&
      paths.every((p) =>
        /^automotriz\/[a-zA-Z0-9-]+\/(auto|pieza)\/[a-f0-9-]+\/[a-f0-9-]+\/(detalle|miniatura)\.webp$/.test(
          p,
        ),
      ),
    'Ruta de limpieza inválida.',
  );
  const { S3Client, DeleteObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env['FINDI_R2_ACCESS_KEY_ID'] || '',
      secretAccessKey: process.env['FINDI_R2_SECRET_ACCESS_KEY'] || '',
    },
  });
  try {
    await Promise.all(
      paths.map((Key) =>
        client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key })),
      ),
    );
  } finally {
    client.destroy();
  }
}
