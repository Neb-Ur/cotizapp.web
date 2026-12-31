export const conditionLabel = (value: string): string =>
  (
    ({
      sin_informar: 'Sin informar',
      buen_estado: 'Buen estado',
      con_detalles: 'Con detalles',
      para_reparar: 'Para reparar o repuestos',
      usado: 'Usado (registro anterior)',
      nuevo: 'Nuevo',
      en_desarme: 'En desarme',
      reacondicionado: 'Reacondicionado (registro anterior)',
    }) as Record<string, string>
  )[value] || value;
export const availabilityLabel = (value: string): string =>
  value === 'vendida' ? 'Vendida' : value === 'disponible' ? 'Disponible' : 'Consultar disponibilidad';

// Only flag unambiguous whole descriptions. A new accessory can accompany a used part.
export function conditionConflict(piece: { condition: string; description?: string }) {
  const description = (piece.description || '').trim().toLowerCase().replace(/[.!]+$/, '');
  return (piece.condition === 'buen_estado' && /^(pieza )?(nuev[oa]|sin uso)$/.test(description)) ||
    (piece.condition === 'nuevo' && /^(pieza )?usad[oa]$/.test(description));
}
export const normalized = (value: string) =>
  (value || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export const vehicleMakes = (config: any): string[] =>
  [
    ...new Set<string>([
      ...(config?.makes || []),
      ...(config?.vehicles || []).map((v: any) => v.make),
    ]),
  ].sort((a, b) => a.localeCompare(b, 'es'));
export const vehicleModels = (config: any, make: string): string[] =>
  [
    ...new Set<string>(
      (config?.vehicles || [])
        .filter((v: any) => normalized(v.make) === normalized(make))
        .map((v: any) => v.model),
    ),
  ].sort((a, b) => a.localeCompare(b, 'es'));

export interface CatalogEntry {
  id: string;
  kind: 'make' | 'model' | 'part';
  name: string;
  make?: string;
}

export function inventoryOptions(config: any, catalog: CatalogEntry[] = []) {
  return {
    ...config,
    makes: [
      ...(config?.makes || []),
      ...catalog
        .filter((entry) => entry.kind === 'make')
        .map((entry) => entry.name),
    ],
    vehicles: [
      ...(config?.vehicles || []),
      ...catalog
        .filter((entry) => entry.kind === 'model')
        .map((entry) => ({ make: entry.make, model: entry.name })),
    ],
  };
}

export function pieceSuggestions(
  config: any,
  catalog: CatalogEntry[] = [],
): string[] {
  return [
    ...new Set<string>([
      'Portalón',
      ...(Object.values(config?.suggestions || {}).flat() as string[]),
      ...catalog
        .filter((entry) => entry.kind === 'part')
        .map((entry) => entry.name),
    ]),
  ];
}

export const storeStatusLabel = (value: string): string =>
  (
    ({
      activo: 'Desbloqueada',
      suspendido: 'Bloqueada',
      pendiente_activacion: 'Pendiente de verificar correo',
      pausado: 'Pausada por el negocio',
    }) as Record<string, string>
  )[value] || value;

export const publicationLabel = (value: string): string =>
  (
    ({
      borrador: 'Borrador',
      publicado: 'Publicada',
      pausado: 'Pausada',
      archivado: 'Archivada',
    }) as Record<string, string>
  )[value] || value;
