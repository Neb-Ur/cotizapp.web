import { requireFields } from './domain.js';

export function catalogYears(input: unknown, year: number, title: string) {
  const max = new Date().getFullYear() + 1;
  const valid = (n: number) => Number.isInteger(n) && n >= 1886 && n <= max;
  const result = new Set<number>();
  const ranges = Array.isArray(input)
    ? input
    : String(input ?? '')
        .split(/[,;|]/)
        .filter((v) => v.trim());
  if (!ranges.length && !year) {
    // Only unambiguous, fully written year ranges. Do not infer single years from model numbers.
    for (const pair of title.matchAll(
      /\b((?:19|20)\d{2})\s*(?:[-–—/]|al|a)\s*((?:19|20)\d{2})\b/gi,
    )) {
      const a = Number(pair[1]),
        b = Number(pair[2]);
      if (valid(a) && valid(b) && a <= b && b - a <= 40)
        for (let y = a; y <= b; y++) result.add(y);
    }
  }
  requireFields(ranges.length <= 150, 'Revisa los años.');
  for (const raw of ranges) {
    const pair = String(raw)
      .trim()
      .match(/^(\d{4})(?:\s*[-–—]\s*(\d{4}))?$/);
    const a = Number(pair?.[1]),
      b = Number(pair?.[2] ?? a);
    requireFields(
      valid(a) && valid(b) && a <= b,
      'Usa años o rangos como 2014-2022.',
    );
    for (let y = a; y <= b; y++) result.add(y);
  }
  if (year) result.add(year);
  return [...result].sort((a, b) => a - b);
}
export function yearLabel(years: number[] = []) {
  const labels: string[] = [];
  for (let i = 0; i < years.length; i++) {
    const first = years[i];
    while (years[i + 1] === years[i] + 1) i++;
    labels.push(first === years[i] ? String(first) : first + '–' + years[i]);
  }
  return labels.join(', ');
}
