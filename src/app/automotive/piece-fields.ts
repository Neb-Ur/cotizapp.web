export const conditionLabel = (value: string): string =>
  (
    ({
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
  value === 'vendida' ? 'Vendida' : 'Disponible';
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
