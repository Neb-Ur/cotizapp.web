import { readFile } from "node:fs/promises";
const normalized = (v) =>
  v
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export async function chileCatalog() {
  const data = JSON.parse(
    await readFile(
      new URL("../assets/chile-catalog/selection.json", import.meta.url),
      "utf8",
    ),
  );
  const pairs = new Set(),
    aliases = new Set();
  for (const brand of data.brands)
    for (const entry of brand.models) {
      const key = normalized(brand.make) + ":" + normalized(entry.model);
      if (
        !brand.make ||
        brand.make.length > 80 ||
        !entry.model ||
        entry.model.length > 80 ||
        pairs.has(key) ||
        !entry.evidence.length
      )
        throw new Error("INVALID_CHILE_CATALOG");
      pairs.add(key);
      for (const evidence of entry.evidence) {
        const url = new URL(evidence.source);
        if (
          url.protocol !== "https:" ||
          !(
            url.hostname.endsWith(".cl") || url.origin === "https://www.byd.com"
          )
        )
          throw new Error("CHILE_CATALOG_REQUIRES_LOCAL_SOURCE");
      }
      for (const alias of entry.aliases) {
        const aliasKey = normalized(brand.make) + ":" + alias;
        if (alias !== normalized(alias) || aliases.has(aliasKey))
          throw new Error("AMBIGUOUS_CHILE_MODEL_ALIAS");
        aliases.add(aliasKey);
      }
    }
  return data;
}
export function chileCatalogMigration(data) {
  const q = (s) => "'" + s.replaceAll("'", "''") + "'";
  const values = data.brands.flatMap((b) =>
    b.models.map(
      (m) =>
        ` (${q(b.make)},${q(m.model)},${q(m.evidence[0].source)},ARRAY[${m.aliases.map(q).join(",")}]::text[])`,
    ),
  );
  return `BEGIN;\n-- Curated commercial models for Chile. Evidence and explicit scope: functions/scripts/assets/chile-catalog/selection.json.\n-- Preserve listings and historical rows; only the selection flags and reference aliases change.\nALTER TABLE findi.auto_vehicle_models ADD COLUMN chile_aliases text[] NOT NULL DEFAULT '{}';\nUPDATE findi.auto_vehicle_models SET chile_source=NULL;\nINSERT INTO findi.auto_vehicle_models(make,model,chile_source,chile_aliases) VALUES\n${values.join(",\n")}\nON CONFLICT(make_key,model_key) DO UPDATE SET make=EXCLUDED.make,model=EXCLUDED.model,chile_source=EXCLUDED.chile_source,chile_aliases=EXCLUDED.chile_aliases;\nCOMMIT;\n`;
}

export function chileCatalogReport(data) {
  const count = data.brands.reduce((n, b) => n + b.models.length, 0);
  const rows = [...data.brands].sort((a, b) =>
    a.make.localeCompare(b.make, "es"),
  );
  return `# Catálogo acotado de vehículos comercializados en Chile\n\nRevisión: ${data.updatedAt}. Selección publicada: **${rows.length} marcas y ${count} modelos comerciales**, frente a las 147 marcas y 2.319 entradas anteriores.\n\nSe incluyen modelos actuales y descontinuados seleccionados para búsqueda de repuestos. Se excluyen marcas marginales de la lista anterior, descripciones genéricas, capacidades de carga y códigos de equipamiento. No es un censo exhaustivo del parque vehicular ni una lista de vehículos nuevos disponibles hoy. La selección no implica compatibilidad de piezas: se debe revisar año, versión, motor y código de repuesto.\n\nMahindra queda limitada por indicación del propietario a KUV100, XUV300, XUV500 y Scorpio. Otros nombres con antecedentes chilenos se excluyen del selector por alcance; su exclusión no significa que nunca se comercializaron en el país.\n\n## Marcas y modelos incluidos\n\n| Marca | Cantidad | Modelos |\n|---|---:|---|\n${rows.map((b) => `| ${b.make} | ${b.models.length} | ${b.models.map((m) => m.model).join(", ")} |`).join("\n")}\n\n## Fuentes y límites\n\n- [ANAC, noviembre de 2026](https://www.anac.cl/wp-content/uploads/2026/12/ANAC-Mercado-Automotor-Noviembre-2026.pdf): contexto del mercado nacional; no se usa su ranking parcial como catálogo completo.\n- [SII, vehículos livianos 2026](https://www.sii.cl/servicios_online/1049-2612.html): corroboración histórica por modelo, no criterio automático de inclusión ni medición de frecuencia.\n- Catálogos oficiales chilenos consultados: [Toyota](https://toyota.cl/), [Hyundai](https://www.hyundai.cl/), [Kia](https://www.kia.cl/), [Chevrolet](https://www.chevrolet.cl/), [Nissan](https://www.nissan.cl/), [Suzuki](https://www.suzuki.cl/), [Mazda](https://www.mazda.cl/), [Ford](https://www.ford.cl/), [Subaru](https://www.subaru.cl/), [Mitsubishi](https://www.mitsubishi-motors.cl/), [Renault](https://www.renault.cl/), [Peugeot](https://www.peugeot.cl/), [Volkswagen](https://www.volkswagen.cl/), [Chery](https://www.chery.cl/), [Changan](https://www.changan.cl/), [JAC](https://www.jacautoschile.cl/), [MG](https://www.mgmotor.cl/), [Geely](https://www.geely.cl/), [GWM](https://www.gwm.cl/), [BYD Chile](https://www.byd.com/cl), [BAIC](https://www.baic.cl/) y [Opel](https://www.opel.cl/). No todos los modelos históricos de la tabla siguen en sus catálogos actuales.\n- La evidencia individual y los alias de búsqueda se registran en [selection.json](../functions/scripts/assets/chile-catalog/selection.json). Los alias mantienen encontrables las publicaciones con nombres anteriores, sin modificar sus datos.\n\nLas marcas o modelos fuera de esta selección pueden existir en Chile. Para añadirlos se requiere una revisión comercial específica; un registro aislado no los incorpora automáticamente.\n`;
}
