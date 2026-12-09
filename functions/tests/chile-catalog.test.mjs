import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  chileCatalog,
  chileCatalogMigration,
  chileCatalogReport,
} from "../scripts/lib/chile-catalog.mjs";

test("curated Chile selection has explicit evidence, unambiguous aliases and reproducible migration/report", async () => {
  const data = await chileCatalog();
  assert.equal(data.brands.length, 47);
  assert.equal(
    data.brands.reduce((n, b) => n + b.models.length, 0),
    661,
  );
  assert.deepEqual(
    data.brands.find((b) => b.make === "Mahindra").models.map((m) => m.model),
    ["KUV100", "XUV300", "XUV500", "Scorpio"],
  );
  for (const b of data.brands)
    for (const m of b.models) {
      assert.ok(
        m.aliases.includes(
          m.model
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase(),
        ),
      );
      assert.ok(!/sin modelo|^sedan$|^suv$|\bkgs?\b/i.test(m.model), m.model);
    }
  assert.equal(
    chileCatalogMigration(data),
    await readFile(
      new URL("../../sql/findi/035-curated-chile-models.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(
    chileCatalogReport(data),
    await readFile(
      new URL("../../docs/catalogo-vehiculos-chile.md", import.meta.url),
      "utf8",
    ),
  );
});
