import test from "node:test";
import assert from "node:assert/strict";
import { rankSearch } from "../lib/automotive/search-ranking.js";

const shop = (store_id, n, plan = "business", featured = 0, seen = 0) =>
  Array.from({ length: n }, (_, i) => ({
    id: store_id + "/" + i,
    store_id,
    tier: 1,
    plan,
    promoted: i < featured,
    seen,
    ads: seen,
  }));
const seller = (id) => id.split("/")[0];

test("20 paid sellers rotate independently of a 5000 vs 100 item inventory", () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    shop(String(i), i ? 100 : 5000, "business", 40),
  ).flat();
  const winners = new Set();
  for (let seed = 0; seed < 500; seed++) {
    const { ids, sponsored } = rankSearch(rows, String(seed), 49);
    assert.equal(sponsored.size, 4);
    assert.equal(new Set([...sponsored].map(seller)).size, 4);
    assert.equal(new Set(ids.slice(0, 20).map(seller)).size, 20);
    assert.equal(new Set(ids).size, 49);
    winners.add(seller(ids[0]));
    assert.deepEqual(rankSearch(rows, String(seed), 25).ids, ids.slice(0, 25));
  }
  assert.equal(winners.size, 20);
});

test("seller weights converge to 1:2:3:5, exposure reduces priority and scarcity fills slots", () => {
  const rows = ["gratis", "crecimiento", "profesional", "business"].flatMap(
    (plan, i) => shop(String(i), 10, plan),
  );
  const counts = [0, 0, 0, 0];
  let overexposed = 0;
  const pair = [...shop("a", 1, "gratis", 0, 1000), ...shop("b", 1, "gratis")];
  for (let i = 0; i < 5500; i++) {
    counts[seller(rankSearch(rows, String(i), 25).ids[0])]++;
    if (rankSearch(pair, String(i), 25).ids[0] === "a/0") overexposed++;
  }
  [1, 2, 3, 5].forEach((w, i) =>
    assert.ok(Math.abs(counts[i] - w * 500) < 100),
  );
  assert.ok(overexposed < 800);
  assert.equal(rankSearch(rows, "a", 41).ids.length, 40);
});

test("direct matches outrank ads, ten shops each get two of twenty", () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    shop(String(i), 5, "profesional", 3),
  ).flat();
  rows.push({ ...shop("other", 1, "gratis")[0], tier: 2 });
  const { ids } = rankSearch(rows, "abc", 60);
  for (let i = 0; i < 10; i++)
    assert.equal(
      ids.slice(0, 20).filter((x) => seller(x) === String(i)).length,
      2,
    );
  assert.equal(ids.at(-1), "other/0");
  rows.at(-1).tier = 0;
  assert.equal(rankSearch(rows, "abc", 25).ids[0], "other/0");
});
