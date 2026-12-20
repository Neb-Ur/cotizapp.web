import { createHash } from 'node:crypto';

export const TERMS_VERSION = 'auto-2026-12-04';
export const SITE = 'https://trovio.cl';
export const isActiveListing = (p: any) =>
  p.state === 'publicado' && p.availability === 'disponible' && p.stock > 0;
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
  'Rancagua',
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
  if (n && (!/^\d{8,15}$/.test(n) || /^(56)?0+$/.test(n)))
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
export const CONDITIONS = [
  'nuevo',
  'buen_estado',
  'con_detalles',
  'en_desarme',
  'para_reparar',
];
export const MAKES = [
  'Toyota',
  'Hyundai',
  'Kia',
  'Chevrolet',
  'Nissan',
  'Suzuki',
  'Peugeot',
  'Citroën',
  'Renault',
  'Volkswagen',
  'Ford',
  'Mazda',
  'Honda',
  'Mitsubishi',
  'Subaru',
  'Mahindra',
  'BMW',
  'Mercedes-Benz',
  'Audi',
  'Fiat',
  'Chery',
  'JAC',
  'MG',
  'Great Wall',
  'Haval',
  'Changan',
  'Geely',
  'BYD',
  'Volvo',
  'Opel',
  'SsangYong',
  'RAM',
  'Dodge',
  'Jeep',
];
export const effectiveAvailability = (p: any) =>
  p.stock <= 0 || p.availability === 'vendida' ? 'vendida' : 'disponible';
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
export function optionalVin(value: any) {
  const vin = text(value, 40).toUpperCase();
  requireFields(
    !vin || /^[A-HJ-NPR-Z0-9]{17}$/.test(vin),
    'El VIN debe tener 17 caracteres, sin I, O ni Q.',
  );
  return vin;
}
export function partInput(input: any) {
  requireFields(input && typeof input === 'object');
  const state = ['borrador', 'publicado', 'pausado', 'archivado'].includes(
    input.state,
  )
    ? input.state
    : 'borrador';
  const name = text(input.name, 120);
  requireFields(
    CONDITIONS.includes(input.condition),
    'Selecciona la condición de esta pieza.',
  );
  const condition = input.condition as string;
  const price =
    input.price == null || input.price === '' ? null : Number(input.price);
  requireFields(
    price === null || integer(price, 1, 2000000000),
    'Indica un precio positivo o deja el campo vacío.',
  );
  requireFields(
    ['disponible', 'vendida'].includes(input.availability),
    'Selecciona Disponible o Vendida.',
  );
  const availability = input.availability as string;
  const stock = input.stock == null ? 1 : Number(input.stock);
  requireFields(
    integer(stock, availability === 'vendida' ? 0 : 1, 99999),
    'Indica una cantidad entera entre 1 y 99999.',
  );
  const details = {
    ...(input.vehicle?.engine !== undefined
      ? { vehicleEngine: text(input.vehicle.engine, 80) }
      : {}),
    ...(input.vehicle?.version !== undefined
      ? { vehicleVersion: text(input.vehicle.version, 100) }
      : {}),
    ...(input.vehicle?.transmission !== undefined
      ? { vehicleTransmission: text(input.vehicle.transmission, 80) }
      : {}),
    vin: optionalVin(input.vin),
    position: text(input.position, 80),
    description: text(input.description, 1200),
    internalCode: text(input.internalCode, 80),
    brand: text(input.brand, 80),
  };
  if (state === 'publicado') {
    requireFields(name, 'Escribe el nombre de la pieza.');
    requireFields(
      ['nuevo', 'buen_estado'].includes(condition) || details.description,
      'Describe los detalles o daños conocidos de esta pieza.',
    );
  }
  return {
    id: id(input.id),
    revision: Number(input.revision || 0),
    donorId: input.donorId ? id(input.donorId) : null,
    name,
    system: SYSTEMS.includes(input.system) ? input.system : 'Otros',
    partNumber: text(input.partNumber, 80),
    stock: availability === 'vendida' ? 0 : stock,
    price,
    condition,
    state,
    availability,
    details,
    vehicle: vehicle(input.vehicle, false),
    confirmAvailability: true,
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
          CONDITIONS.includes(p.condition) &&
          p.leadTime,
        'Completa cantidad, precio, condición y plazo de cada pieza disponible.',
      );
    if (
      !draft &&
      state === 'disponible' &&
      !['nuevo', 'buen_estado'].includes(p.condition)
    )
      requireFields(
        p.notes,
        'Describe los detalles o daños de la pieza ofrecida.',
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

export function rut(value: unknown) {
  const raw = text(value, 30)
    .replace(/[.\s-]/g, '')
    .toUpperCase();
  requireFields(
    /^[0-9]{7,8}[0-9K]$/.test(raw),
    'Indica un RUT válido del responsable.',
  );
  const digits = raw.slice(0, -1).replace(/^0+/, ''),
    verifier = raw.slice(-1);
  requireFields(digits.length >= 7, 'Indica un RUT válido del responsable.');
  let sum = 0,
    multiplier = 2;
  for (const digit of [...digits].reverse()) {
    sum += Number(digit) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const result = 11 - (sum % 11);
  requireFields(
    verifier === (result === 11 ? '0' : result === 10 ? 'K' : String(result)),
    'El dígito verificador del RUT no es válido.',
  );
  return digits + '-' + verifier;
}
export function businessLink(value: any) {
  let link = text(value, 300);
  if (link) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(link)) link = 'https://' + link;
    let parsed: URL;
    try {
      parsed = new URL(link);
    } catch {
      problem('LINK_INVALID', 'Indica un enlace web válido.');
    }
    requireFields(
      ['http:', 'https:'].includes(parsed!.protocol) &&
        !parsed!.username &&
        !parsed!.password &&
        parsed!.hostname.includes('.'),
      'Indica un enlace http o https válido.',
    );
    link = parsed!.toString();
  }
  return link;
}
export function businessLocation(value: any) {
  if (value == null) return null;
  requireFields(
    typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof value.latitude === 'number' &&
      Number.isFinite(value.latitude) &&
      typeof value.longitude === 'number' &&
      Number.isFinite(value.longitude) &&
      Math.abs(value.latitude) <= 90 &&
      Math.abs(value.longitude) <= 180,
    'La ubicación GPS no es válida. Vuelve a capturarla o escribe la dirección.',
  );
  return {
    latitude: Math.round(value.latitude * 1e6) / 1e6,
    longitude: Math.round(value.longitude * 1e6) / 1e6,
  };
}

export function businessInput(input: any) {
  requireFields(
    input?.agreed === true && input?.authority === true,
    'Acepta las condiciones y confirma que representas al negocio.',
  );
  const location = businessLocation(input.location);
  const responsibleName = text(input.responsibleName, 100),
    responsibleRut = rut(input.responsibleRut),
    name = text(input.name, 160),
    address = text(input.address, 300),
    commune = text(input.commune, 80),
    city = input.city === undefined ? 'Santiago' : text(input.city, 100),
    contactPhone = phone(input.phone);
  requireFields(
    responsibleName.length >= 3 &&
      name.length >= 2 &&
      (address.length >= 5 || location) &&
      COMMUNES.includes(commune) &&
      city.length >= 2 &&
      contactPhone,
    'Completa el responsable, nombre, ciudad, dirección, comuna y teléfono del negocio.',
  );
  requireFields(
    ['desarmaduria', 'repuestera'].includes(input.type),
    'Selecciona el tipo de negocio.',
  );
  const link = businessLink(input.link);
  return {
    responsibleName,
    responsibleRut,
    location,
    name,
    address,
    commune,
    city,
    phone: contactPhone,
    type: input.type as string,
    link,
    whatsapp: input.whatsapp === true,
    publicAddress: input.publicAddress !== false,
  };
}
