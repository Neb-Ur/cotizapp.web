import { catalogYears, yearLabel } from './catalog-fields.js';
import { normalizePartName, referenceMedia } from './index-policy.js';

function key(s: string) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
export function fillProduct(
  item: any,
  vehicles: { make: string; model: string }[],
) {
  const name = normalizePartName(item.name);
  const words = ' ' + key(name) + ' ';
  const has = (phrase: string) =>
    !!phrase && words.includes(' ' + key(phrase) + ' ');
  const makes = [...new Set(vehicles.map((v) => v.make).filter(has))];
  const make = item.make || (makes.length === 1 ? makes[0] : '');
  const matches = vehicles.filter(
    (v) =>
      key(v.make) === key(make) &&
      key(v.model).length > 1 &&
      has(v.model) &&
      !/^\d{4}$/.test(v.model),
  );
  const models = matches.filter(
    (v) =>
      !matches.some(
        (other) =>
          other !== v &&
          (' ' + key(other.model) + ' ').includes(' ' + key(v.model) + ' '),
      ),
  );
  let years = yearLabel(catalogYears('', 0, name));
  if (item.years) {
    try {
      years = yearLabel(catalogYears(String(item.years), 0, name));
    } catch {
      /* Leave ambiguous dates for review. */
    }
  }
  const media = referenceMedia(name)[0];
  return {
    ...item,
    name,
    images: [],
    make,
    model: item.model || models.map((v) => v.model).join(', '),
    years,
    referenceUrl: media?.url,
  };
}
