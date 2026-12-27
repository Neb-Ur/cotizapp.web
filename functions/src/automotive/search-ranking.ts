import { searchWeight } from './seller-plans.js';
import { hash } from './domain.js';

type Candidate = {
  id: string;
  store_id: string;
  tier: number;
  plan: string;
  promoted: boolean;
  seen: number;
  ads: number;
};
// Exponential races give each seller one weighted ticket, regardless of stock.
// Closed calendar days keep the exposure correction fixed during pagination.
function ticket(seed: string, key: string, weight: number, seen: number) {
  const u =
    (parseInt(hash(seed + '|' + key).slice(0, 12), 16) + 1) / (2 ** 48 + 1);
  return (-Math.log(u) * Math.sqrt(1 + seen / (10 * weight))) / weight;
}

export function rankSearch(rows: Candidate[], seed: string, limit: number) {
  const ids: string[] = [];
  const sponsored = new Set<string>();
  const used = new Map<string, number>();
  // Verified businesses first, then the same three relevance levels for other matches.
  for (const tier of [0, 1, 2, 3, 4, 5]) {
    const groups = new Map<string, Candidate[]>();
    for (const row of rows) {
      if (row.tier !== tier) continue;
      const group = groups.get(row.store_id) ?? [];
      group.push(row);
      groups.set(row.store_id, group);
    }
    const sellers = Array.from(groups, ([store, parts]) => {
      const { plan, seen, ads } = parts[0];
      const weight = searchWeight(plan);
      return {
        store,
        parts,
        weight,
        score: ticket(seed, store, weight, seen),
        ad: ticket(seed, 'ad:' + store, weight, ads),
      };
    });
    const take = (store: string, id: string) => {
      ids.push(id);
      used.set(store, (used.get(store) ?? 0) + 1);
    };
    // Reserve up to four slots within this relevance tier, without displacing
    // a stronger match. A second round is possible only with sparse supply.
    const eligible = sellers
      .filter((s) => s.parts[0].promoted)
      .sort((a, b) => a.ad - b.ad);
    for (let round = 0; round < 2; round++) {
      for (const s of eligible) {
        if (sponsored.size >= 4 || ids.length >= 20) break;
        if (!s.parts[0]?.promoted || (used.get(s.store) ?? 0) >= 2) continue;
        const part = s.parts.shift()!;
        sponsored.add(part.id);
        take(s.store, part.id);
      }
    }
    sellers.sort((a, b) => a.score - b.score);
    for (let round = 0; round < 2 && ids.length < 20; round++) {
      for (const s of sellers) {
        if (ids.length >= 20) break;
        if (!s.parts.length || (used.get(s.store) ?? 0) > round) continue;
        take(s.store, s.parts.shift()!.id);
      }
    }
    // Exhaust this tier before weaker matches. Interleave the remaining
    // inventory in weighted rounds, including shops with no featured items.
    for (let round = 0; ids.length < limit; round++) {
      let added = false;
      for (const s of sellers) {
        const start = round * s.weight;
        for (
          let i = start;
          i < Math.min(start + s.weight, s.parts.length);
          i++
        ) {
          ids.push(s.parts[i].id);
          added = true;
          if (ids.length >= limit) break;
        }
        if (ids.length >= limit) break;
      }
      if (!added) break;
    }
    if (ids.length >= limit) break;
  }
  return { ids, sponsored };
}
