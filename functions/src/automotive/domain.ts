import { createHash } from 'node:crypto';

export const TERMS_VERSION = 'auto-2026-12-04';
export const SITE = 'https://trovio.cl';
export const COMMUNES = [
  'Santiago',
  'Cerrillos',
  'Cerro Navia',
  'Conchalí',
  'El Bosque',
  'Estación Central',
  'Huechuraba',
  'Independencia',
  'La Cisterna',
  'La Florida',
  'La Granja',
  'La Pintana',
  'La Reina',
  'Las Condes',
  'Lo Barnechea',
  'Lo Espejo',
  'Lo Prado',
  'Macul',
  'Maipú',
  'Ñuñoa',
  'Pedro Aguirre Cerda',
  'Peñalolén',
  'Providencia',
  'Pudahuel',
  'Quilicura',
  'Quinta Normal',
  'Recoleta',
  'Renca',
  'San Joaquín',
  'San Miguel',
  'San Ramón',
  'Vitacura',
  'Puente Alto',
  'San Bernardo',
];
export const SYSTEMS = [
  'Motor',
  'Transmisión',
  'Carrocería',
  'Iluminación',
  'Suspensión',
  'Frenos',
  'Interior',
  'Electrónica',
  'Otros',
];
export const SUGGESTIONS: Record<string, string[]> = {
  Motor: [
    'Motor completo',
    'Culata',
    'Alternador',
    'Motor de arranque',
    'Radiador',
    'Electroventilador',
    'Compresor de aire acondicionado',
    'Turbo',
  ],
  Transmisión: [
    'Caja de cambios',
    'Embrague',
    'Semieje izquierdo',
    'Semieje derecho',
  ],
  Carrocería: [
    'Capó',
    'Parachoques delantero',
    'Parachoques trasero',
    'Tapabarro izquierdo',
    'Tapabarro derecho',
    'Puerta delantera izquierda',
    'Puerta delantera derecha',
    'Espejo izquierdo',
    'Espejo derecho',
  ],
  Iluminación: [
    'Foco delantero izquierdo',
    'Foco delantero derecho',
    'Foco trasero izquierdo',
    'Foco trasero derecho',
    'Neblinero izquierdo',
    'Neblinero derecho',
  ],
  Suspensión: [
    'Amortiguador',
    'Bandeja',
    'Cremallera de dirección',
    'Maza de rueda',
    'Llanta',
    'Neumático',
  ],
  Frenos: [
    'Disco de freno',
    'Cáliper izquierdo',
    'Cáliper derecho',
    'Módulo ABS',
  ],
  Interior: ['Asiento', 'Tablero', 'Volante', 'Panel de puerta', 'Radio'],
  Electrónica: [
    'ECU',
    'Sensor de oxígeno',
    'Panel de instrumentos',
    'Alzavidrio',
  ],
  Otros: [],
};
export class AutoError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const problem = (code: string, message: string, status = 400): never => {
  throw new AutoError(code, message, status);
};
export const text = (v: unknown, max = 500) =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';
export const normalize = (v: unknown) =>
  text(v, 300)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export const id = (v: unknown): string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v,
  )
    ? v
    : problem('ID_INVALID', 'Identificador inválido.');
export const hash = (v: string) => createHash('sha256').update(v).digest('hex');
export const integer = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export const phone = (v: unknown) => {
  const n = text(v, 30).replace(/[\s()+-]/g, '');
  if (n && !/^\d{8,15}$/.test(n))
    problem('PHONE_INVALID', 'Revisa el teléfono en formato internacional.');
  return n;
};
export const email = (v: unknown) => {
  const e = text(v, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    problem('EMAIL_INVALID', 'Revisa el correo.');
  return e;
};
export const requireFields = (
  condition: unknown,
  message = 'Completa los campos necesarios.',
) => {
  if (!condition) problem('FIELDS_REQUIRED', message);
};
export const slug = (v: string) =>
  normalize(v)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const effectiveAvailability = (p: any, now = Date.now()) =>
  p.stock <= 0 || p.availability === 'agotada'
    ? 'agotada'
    : now - new Date(p.confirmed_at).getTime() > 30 * 86400000
      ? 'consultar'
      : p.availability;
export function vehicle(input: any, required = true) {
  const v = {
    make: text(input?.make, 80),
    model: text(input?.model, 80),
    year: input?.year == null || input.year === '' ? null : Number(input.year),
    engine: text(input?.engine, 80),
    transmission: text(input?.transmission, 80),
    version: text(input?.version, 100),
  };
  requireFields(
    !required || (v.make && v.model),
    'Indica la marca y el modelo del vehículo.',
  );
  requireFields(
    v.year === null || integer(v.year, 1886, new Date().getFullYear() + 1),
    'Revisa el año del vehículo.',
  );
  return v;
}
export function application(input: any) {
  const v = vehicle(input);
  const yearTo =
    input?.yearTo == null || input.yearTo === ''
      ? v.year
      : Number(input.yearTo);
  requireFields(
    yearTo === null ||
      integer(yearTo, v.year || 1886, new Date().getFullYear() + 1),
    'Revisa el rango de años.',
  );
  return { ...v, yearTo, notes: text(input?.notes, 400) };
}
export function partInput(input: any) {
  requireFields(input && typeof input === 'object');
  const state = ['borrador', 'publicado', 'pausado', 'archivado'].includes(
    input.state,
  )
    ? input.state
    : 'borrador';
  const name = text(input.name, 120),
    condition = ['usado', 'nuevo', 'reacondicionado', 'para_reparar'].includes(
      input.condition,
    )
      ? input.condition
      : 'usado';
  const stock = Number(input.stock ?? 1),
    price =
      input.price == null || input.price === '' ? null : Number(input.price);
  requireFields(
    integer(stock, 0, 10000),
    'La cantidad debe ser un entero entre 0 y 10000.',
  );
  requireFields(
    price === null || integer(price, 1, 2000000000),
    'Indica un precio positivo o selecciona A cotizar.',
  );
  const availability = ['lista', 'desmontar', 'consultar', 'agotada'].includes(
    input.availability,
  )
    ? input.availability
    : 'consultar';
  const details = {
    position: text(input.position, 80),
    description: text(input.description, 1200),
    internalCode: text(input.internalCode, 80),
    brand: text(input.brand, 80),
    leadTime: text(input.leadTime, 120),
    unknownApplication: input.unknownApplication === true,
  };
  if (state === 'publicado') {
    requireFields(name, 'Escribe el nombre de la pieza.');
    requireFields(
      condition !== 'para_reparar' || details.description,
      'Describe el defecto conocido de la pieza para reparar.',
    );
  }
  const apps = Array.isArray(input.applications)
    ? input.applications.slice(0, 20).map(application)
    : [];
  const donorId = input.donorId ? id(input.donorId) : null;
  if (state === 'publicado' && !donorId)
    requireFields(
      apps.length || details.unknownApplication,
      'Declara la aplicación o selecciona Aplicación por confirmar.',
    );
  return {
    id: id(input.id),
    revision: Number(input.revision || 0),
    donorId,
    name,
    system: SYSTEMS.includes(input.system) ? input.system : 'Otros',
    partNumber: text(input.partNumber, 80),
    stock: availability === 'agotada' ? 0 : stock,
    price,
    condition,
    state,
    availability: stock === 0 ? 'agotada' : availability,
    details,
    applications: apps,
    confirmAvailability: input.confirmAvailability === true,
  };
}
export function quoteInput(input: any) {
  const car = vehicle(input.vehicle),
    lines = Array.isArray(input.lines) ? input.lines : [],
    stores = Array.isArray(input.storeIds) ? [...new Set(input.storeIds)] : [];
  requireFields(
    lines.length >= 1 && lines.length <= 10,
    'Agrega entre una y diez piezas.',
  );
  requireFields(
    stores.length >= 1 && stores.length <= 5,
    'Elige entre uno y cinco negocios.',
  );
  requireFields(
    stores.every((s) => typeof s === 'string' && s.length <= 160),
    'Revisa los destinatarios.',
  );
  const seen = new Set();
  let photos = 0;
  const parsed = lines.map((l: any) => {
    const lid = id(l.id);
    requireFields(!seen.has(lid), 'Hay líneas repetidas.');
    seen.add(lid);
    requireFields(
      text(l.name, 120) && integer(Number(l.quantity), 1, 10000),
      'Revisa el nombre y cantidad de cada pieza.',
    );
    const photoIds = Array.isArray(l.photoIds) ? l.photoIds.map(id) : [];
    photos += photoIds.length;
    return {
      id: lid,
      name: text(l.name, 120),
      quantity: Number(l.quantity),
      position: text(l.position, 80),
      partNumber: text(l.partNumber, 80),
      notes: text(l.notes, 600),
      preferredPartId: l.preferredPartId ? id(l.preferredPartId) : null,
      photoIds,
    };
  });
  requireFields(photos <= 3, 'La solicitud admite hasta tres fotos.');
  const contact = {
    name: text(input.contact?.name, 100),
    phone: input.contact?.sharePhone === true ? phone(input.contact.phone) : '',
    sharePhone: input.contact?.sharePhone === true,
  };
  requireFields(contact.name, 'Indica tu nombre o alias de contacto.');
  return {
    id: id(input.id),
    vehicle: car,
    lines: parsed,
    storeIds: stores as string[],
    contact,
  };
}
export function responseInput(input: any, lines: any[], draft = false) {
  requireFields(
    Array.isArray(input?.lines) && input.lines.length === lines.length,
    'Responde todas las líneas, indicando las que no tienes.',
  );
  const seen = new Set();
  const parsed = input.lines.map((l: any) => {
    const lid = id(l.lineId);
    const original = lines.find((x) => x.id === lid);
    requireFields(
      original && !seen.has(lid),
      'La línea no corresponde a esta solicitud.',
    );
    seen.add(lid);
    const state = ['disponible', 'no_disponible', 'necesito_datos'].includes(
      l.state,
    )
      ? l.state
      : 'necesito_datos';
    const p = {
      lineId: lid,
      state,
      quantity: Number(l.quantity || 0),
      price: l.price == null || l.price === '' ? null : Number(l.price),
      condition: text(l.condition, 40),
      fitment: l.fitment === 'confirmada' ? 'confirmada' : 'por_confirmar',
      leadTime: text(l.leadTime, 120),
      notes: text(l.notes, 600),
      photoIds: Array.isArray(l.photoIds) ? l.photoIds.map(id) : [],
      partId: l.partId ? id(l.partId) : null,
    };
    requireFields(
      p.photoIds.length <= 3,
      'Máximo tres fotos por pieza ofrecida.',
    );
    if (!draft && state === 'disponible')
      requireFields(
        integer(p.quantity, 1, original.data.quantity) &&
          integer(p.price, 1, 2000000000) &&
          ['usado', 'nuevo', 'reacondicionado', 'para_reparar'].includes(
            p.condition,
          ) &&
          p.leadTime,
        'Completa cantidad, precio, condición y plazo de cada pieza disponible.',
      );
    if (!draft && state === 'necesito_datos')
      requireFields(p.notes, 'Indica qué información falta.');
    return p;
  });
  const hours = Number(input.validHours || 48);
  requireFields(
    integer(hours, 1, 168),
    'La vigencia debe estar entre una hora y siete días.',
  );
  return {
    lines: parsed,
    validHours: hours,
    revision: Number(input.revision || 0),
    notes: text(input.notes, 1200),
    pickup: text(input.pickup, 400),
    extraCostsPending: input.extraCostsPending === true,
  };
}
export function summarize(response: any, lines: any[], now = Date.now()) {
  let total = 0,
    covered = 0,
    priced = 0;
  const valid = new Date(response.expires_at).getTime() > now;
  for (const original of lines) {
    const item = response.data.lines.find((l: any) => l.lineId === original.id);
    if (
      valid &&
      item?.state === 'disponible' &&
      item.fitment === 'confirmada' &&
      item.price > 0
    ) {
      total += item.price * item.quantity;
      priced++;
      if (item.quantity === original.data.quantity) covered++;
    }
  }
  return {
    valid,
    total: !valid || !priced || response.data.extraCostsPending ? null : total,
    covered,
    totalLines: lines.length,
    complete:
      valid && covered === lines.length && !response.data.extraCostsPending,
  };
}
