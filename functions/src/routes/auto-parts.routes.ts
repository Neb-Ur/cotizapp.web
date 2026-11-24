import { createHash } from 'node:crypto';
import { Router, raw, type Request, type Response, type NextFunction } from 'express';
import { sqlPool } from '../database/pool.js';
import { useSqlDatabase } from '../database/config.js';
import { AUTO_PART_SYSTEMS, FREE_AUTO_PARTS_LIMIT, autoCatalogText, isAutoId, parseAutoDonor } from '../domain/auto-parts.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { db } from '../lib/firebase.js';
import { COLLECTIONS } from '../lib/collections.js';
import { fail, ok } from '../lib/http.js';
import { CURRENT_STORE_AGREEMENT_VERSION } from '../lib/legal.js';
import { row } from '../repositories/firestore.repository.js';
import { requireCurrentStoreAgreement, storeAgreementDocumentHash } from '../services/store-agreement.service.js';
import { AutoCatalogError, findAutoParts, replaceAutoPartPhoto, saveAutoDonor, storeInventory } from '../services/auto-parts.service.js';
import { IMAGE_CONTENT_TYPES, MAX_IMAGE_BYTES, ImageStorageError, deleteOfferImageFiles, uploadProductImage } from '../services/image-storage.service.js';

export const autoPartsRouter = Router();
const catalogPath = '/repuestos/catalogo';
const inventoryPath = '/desarmadurias/:storeId/inventario';
const photoPath = inventoryPath + '/piezas/:partId/foto';

function requireAutoDatabase(_req: Request, res: Response, next: NextFunction) {
  if (!useSqlDatabase()) return fail(res, 'AUTO_CATALOG_UNAVAILABLE', 'El catálogo de repuestos no está disponible temporalmente.', 503);
  next();
}

async function requireDismantler(req: Request, res: Response, next: NextFunction) {
  const store = await row(COLLECTIONS.stores, req.params.storeId);
  if (store?.tipoNegocio !== 'desarmaduria' || store.esPrueba === true
      || (req.authRole !== 'admin' && store.usuarioDuenoId !== req.authUserId)) {
    return fail(res, 'AUTO_STORE_REQUIRED', 'Este inventario corresponde a la desarmaduría propietaria.', 403);
  }
  if (req.method !== 'GET') {
    const owner = await row(COLLECTIONS.users, store.usuarioDuenoId);
    if (store.estado !== 'activo' || owner?.estadoCuenta !== 'activo' || owner.tratamientoBloqueado === true) {
      return fail(res, 'AUTO_STORE_INACTIVE', 'La desarmaduría debe estar activa para publicar repuestos.', 403);
    }
    if (!await requireCurrentStoreAgreement(req, res, req.params.storeId)) return;
  }
  res.locals.autoStore = store;
  next();
}
const access = [requireAuth, requireRole('ferreteria', 'admin'), requireAutoDatabase, requireDismantler];
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0,24);
const cleanup = (photo: {storagePath: string; thumbnailPath: string}) =>
  deleteOfferImageFiles(photo).catch(() => console.error('AUTO_PART_PHOTO_CLEANUP_FAILED'));

autoPartsRouter.get(catalogPath, requireAutoDatabase, async (req, res) => {
  const terms = autoCatalogText(req.query.q, 160).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ').filter(Boolean);
  const system = autoCatalogText(req.query.system, 60);
  const year = req.query.year === undefined ? null : Number(req.query.year);
  const page = Number(req.query.page ?? 1);
  if ((system && !AUTO_PART_SYSTEMS.includes(system))
      || (year !== null && (!Number.isInteger(year) || year < 1886 || year > new Date().getFullYear() + 1))
      || !Number.isInteger(page) || page < 1 || page > 1000) {
    return fail(res, 'AUTO_SEARCH_INVALID', 'Revisa los filtros de búsqueda.', 400);
  }
  const result = await findAutoParts(await sqlPool(), {
    terms, system, year, offset: (page-1)*24,
    agreementVersion: CURRENT_STORE_AGREEMENT_VERSION, agreementHash: storeAgreementDocumentHash()
  });
  return ok(res, result);
});

autoPartsRouter.get(inventoryPath, ...access, async (req, res) =>
  ok(res, { vehicles: await storeInventory(await sqlPool(), req.params.storeId), limit: FREE_AUTO_PARTS_LIMIT, publicPhone: res.locals.autoStore.telefonoContactoPublico || '' }));

autoPartsRouter.patch(inventoryPath + '/contacto', ...access, async (req, res) => {
  if (typeof req.body?.phone !== 'string') return fail(res, 'AUTO_PHONE_INVALID', 'Ingresa un teléfono de contacto válido.', 400);
  const phone = req.body.phone.trim().replace(/[ ()-]/g, '');
  if (phone && !/^\+?\d{8,15}$/.test(phone)) return fail(res, 'AUTO_PHONE_INVALID', 'Ingresa un teléfono de contacto válido.', 400);
  await db.collection(COLLECTIONS.stores).doc(req.params.storeId).update({ telefonoContactoPublico: phone || null });
  return ok(res, { publicPhone: phone });
});

autoPartsRouter.put(inventoryPath + '/vehiculos/:id', ...access, async (req, res) => {
  const donor = parseAutoDonor(req.params.id, req.body);
  if (!donor) return fail(res, 'AUTO_VEHICLE_INVALID', 'Revisa los datos del vehículo, precio, stock y condición de cada repuesto.', 400);
  try {
    const pool = await sqlPool();
    const removed = await saveAutoDonor(pool, req.params.storeId, donor);
    await Promise.all(removed.map(cleanup));
    return ok(res, { vehicles: await storeInventory(pool, req.params.storeId), limit: FREE_AUTO_PARTS_LIMIT, publicPhone: res.locals.autoStore.telefonoContactoPublico || '' });
  } catch (error) {
    if (error instanceof AutoCatalogError) return fail(res, error.code, error.message, error.status);
    throw error;
  }
});

autoPartsRouter.post(photoPath, ...access, raw({type: IMAGE_CONTENT_TYPES, limit: MAX_IMAGE_BYTES}), async (req, res) => {
  const { partId, storeId } = req.params;
  if (!isAutoId(partId)) return fail(res, 'AUTO_PART_NOT_FOUND', 'No se encontró el repuesto.', 404);
  const pool = await sqlPool();
  const existing = await pool.query('SELECT 1 FROM findi.auto_parts WHERE id=$1 AND store_id=$2', [partId, storeId]);
  if (!existing.rowCount) return fail(res, 'AUTO_PART_NOT_FOUND', 'No se encontró el repuesto.', 404);
  try {
    const image = await uploadProductImage(req.body, (req.get('Content-Type') || '').split(';')[0].toLowerCase(), `locales/${hash(storeId)}/ofertas/${hash(partId)}`);
    const photo = { url: image.storageImageUrl, thumbnailUrl: image.thumbnailImageUrl, storagePath: image.storageImagePath, thumbnailPath: image.thumbnailImagePath };
    let prior;
    try {
      prior = await replaceAutoPartPhoto(pool, storeId, partId, photo);
    } catch (error) {
      if (error instanceof AutoCatalogError) await cleanup(photo);
      throw error;
    }
    if (prior) await cleanup(prior);
    return ok(res, { imageUrl: photo.thumbnailUrl });
  } catch (error) {
    if (error instanceof AutoCatalogError || error instanceof ImageStorageError) return fail(res, error.code, error.message, error.status);
    throw error;
  }
});

autoPartsRouter.delete(photoPath, ...access, async (req, res) => {
  if (!isAutoId(req.params.partId)) return fail(res, 'AUTO_PART_NOT_FOUND', 'No se encontró el repuesto.', 404);
  try {
    const prior = await replaceAutoPartPhoto(await sqlPool(), req.params.storeId, req.params.partId, null);
    if (prior) await cleanup(prior);
    return ok(res, { imageUrl: null });
  } catch (error) {
    if (error instanceof AutoCatalogError) return fail(res, error.code, error.message, error.status);
    throw error;
  }
});
