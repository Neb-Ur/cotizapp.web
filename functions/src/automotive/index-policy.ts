import { createRequire } from 'node:module';
const robotsParser: (
  url: string,
  rules: string,
) => {
  isAllowed(url: string, agent: string): boolean | undefined;
  getCrawlDelay(agent: string): number | undefined;
} = createRequire(import.meta.url)('robots-parser');
import { requireFields } from './domain.js';

export const observed = 'coalesce(p.checked_at,p.updated_at)';
export const eligible = `p.active AND NOT p.sold_out AND ${observed} >= now()-interval '30 days'`;
export const publicPrice = `(CASE WHEN ${observed} >= now()-interval '15 days' THEN p.price END)`;
export const ageFields = `,now()-${observed}>interval '7 days' AS aging,now()-${observed}>interval '15 days' AS expired`;

export function checkRules(origin: string, rules: string, link: string) {
  return storeRules(origin, rules)(link);
}

export function storeRules(origin: string, rules: string) {
  const parser = robotsParser(origin + '/robots.txt', rules);
  return (link: string) => {
    requireFields(
      parser.isAllowed(link, 'Trovio') === true,
      'La ruta está restringida por robots.txt.',
    );
    return Math.max(5, Math.ceil(parser.getCrawlDelay('Trovio') || 0));
  };
}

export function normalizePartName(value: string) {
  return value
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^(?:oferta|promoci[oó]n|env[ií]o gratis)\s*[:!|–-]+\s*/iu, '')
    .replace(
      /\s*(?:[|–-]\s*)?(?:env[ií]o gratis|comprar ahora|oferta especial)[! ]*$/iu,
      '',
    )
    .replace(/\s+([,;)])/g, '$1')
    .trim();
}

const patterns: [RegExp, string][] = [
  [/^radiador(es)?\b(?!.*(aceite|calefaccion|aire acondicionado))/, 'radiador'],
  [/^(opticos?|focos? delanteros?|faros? delanteros?)\b/, 'optico'],
  [/^discos? (de )?frenos?\b/, 'disco'],
  [/^(juego de )?pastillas? (de )?frenos?\b/, 'pastillas'],
  [/^filtro (de )?aceite\b(?!.*(elemento|cartucho))/, 'aceite'],
  [/^filtro (de )?aire\b(?!.*(polen|cabina|acondicionado|habitaculo))/, 'aire'],
  [/^bujias?\b(?!.*(precalent|incandesc))/, 'bujia'],
  [/^alternador\b/, 'alternador'],
  [/^amortiguador\b(?!.*(portal[oó]n|maletero|capot))/, 'amortiguador'],
  [/^bomba (de )?agua\b/, 'bomba'],
  [/^disco (de )?embrague\b/, 'embrague'],
  [/^bateria\b/, 'bateria'],
  [/^(espejo (lateral|exterior)|retrovisor exterior)\b/, 'espejo'],
  [/^(farol|foco|piloto) trasero\b/, 'farol'],
  [/^rodamiento (de )?rueda\b/, 'rodamiento'],
  [/^correa (de )?(accesorios|alternador|serpentina)\b/, 'correa'],
];
export function referenceMedia(name: string) {
  const key = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const match = patterns.find(([pattern]) => pattern.test(key));
  if (!match) return [];
  const url = '/assets/referencias/' + match[1] + '.webp';
  return [
    { id: match[1], url, thumb: url, thumbnail_url: url, reference: true },
  ];
}
