export const DONOR_SYSTEMS:Record<string,string[]>={
 'Motor':['Motor completo','Culata','Alternador','Motor de arranque','Radiador','Electroventilador','Compresor de aire acondicionado','Bomba de agua','Bomba de aceite','Bomba de combustible','Inyector','Cuerpo de aceleración','Filtro de aire','Múltiple de admisión','Múltiple de escape','Turbo','Cárter','Soporte de motor'],
 'Transmisión':['Caja de cambios','Embrague','Volante de motor','Semieje izquierdo','Semieje derecho','Palanca de cambios','Diferencial'],
 'Iluminación':['Foco delantero izquierdo','Foco delantero derecho','Neblinero izquierdo','Neblinero derecho','Foco trasero izquierdo','Foco trasero derecho','Tercera luz de freno'],
 'Carrocería':['Capó','Parachoques delantero','Parachoques trasero','Tapabarro izquierdo','Tapabarro derecho','Puerta delantera izquierda','Puerta delantera derecha','Puerta trasera izquierda','Puerta trasera derecha','Portalón','Espejo lateral izquierdo','Espejo lateral derecho','Parrilla frontal'],
 'Suspensión y dirección':['Amortiguador delantero izquierdo','Amortiguador delantero derecho','Amortiguador trasero','Bandeja de suspensión','Cremallera de dirección','Bomba de dirección','Maza de rueda','Llanta','Neumático'],
 'Frenos':['Disco de freno delantero','Cáliper izquierdo','Cáliper derecho','Bomba de freno','Servofreno','Módulo ABS'],
 'Interior':['Asiento delantero izquierdo','Asiento delantero derecho','Asiento trasero','Tablero','Volante','Panel de puerta','Cinturón de seguridad','Radio'],
 'Electrónica':['ECU','Panel de instrumentos','Alternador regulador','Sensor de oxígeno','Sensor de cigüeñal','Motor de limpiaparabrisas','Alzavidrio izquierdo','Alzavidrio derecho','Comando de luces']
};

export const FREE_AUTO_PARTS_LIMIT = 100;
export const AUTO_PART_SYSTEMS = [...Object.keys(DONOR_SYSTEMS), 'Otros'];
export const AUTO_PART_CONDITIONS = ['usado', 'reacondicionado', 'para_reparar', 'nuevo'] as const;
export type AutoPartCondition = typeof AUTO_PART_CONDITIONS[number];

export interface AutoPartInput {
  id: string;
  name: string;
  system: string;
  partNumber: string;
  description: string;
  price: number;
  stock: number;
  condition: AutoPartCondition;
  published: boolean;
}

export interface AutoDonorInput {
  id: string;
  revision: number;
  make: string;
  model: string;
  year: number;
  engine: string;
  internalCode: string;
  parts: AutoPartInput[];
}

export const autoCatalogText = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

export const isAutoId = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isIntegerBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

export function parseAutoDonor(id: string, body: unknown): AutoDonorInput | null {
  if (!isAutoId(id) || !isRecord(body) || !isIntegerBetween(body['revision'], 0, 2_000_000_000)
      || !isIntegerBetween(body['year'], 1886, new Date().getFullYear() + 1)
      || !Array.isArray(body['parts']) || body['parts'].length > FREE_AUTO_PARTS_LIMIT) return null;
  const make = autoCatalogText(body['make'], 80);
  const model = autoCatalogText(body['model'], 80);
  if (!make || !model) return null;
  const parts: AutoPartInput[] = [];
  const ids = new Set<string>();
  for (const value of body['parts']) {
    if (!isRecord(value)) return null;
    const { id: partId, price, stock, published } = value;
    const name = autoCatalogText(value['name'], 120);
    const system = autoCatalogText(value['system'], 60);
    const condition = AUTO_PART_CONDITIONS.find(item => item === value['condition']);
    if (!isAutoId(partId) || ids.has(partId) || !name || !AUTO_PART_SYSTEMS.includes(system)
        || !condition || !isIntegerBetween(price, 1, 2_000_000_000)
        || !isIntegerBetween(stock, 0, 10_000) || typeof published !== 'boolean') return null;
    ids.add(partId);
    parts.push({ id: partId, name, system, condition, price, stock, published,
      partNumber: autoCatalogText(value['partNumber'], 80), description: autoCatalogText(value['description'], 600) });
  }
  return { id, make, model, parts, year: body['year'], revision: body['revision'],
    engine: autoCatalogText(body['engine'], 80), internalCode: autoCatalogText(body['internalCode'], 80) };
}
