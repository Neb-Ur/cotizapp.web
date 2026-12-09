# Chilean vehicle selection catalog

Superseded for selectors by migration 035 and the [curated commercial selection report](../../docs/catalogo-vehiculos-chile.md). SII remains supporting historical evidence; it is no longer copied wholesale into the selection list.

Migration 034 replaces the effective global selection list with 2,319 make/model pairs in 147 brands supported by Chilean sources. Of the 1,886 previous global pairs, 863 are verified locally and 1,023 are excluded from the selectors. Historical reference rows and all seller listings remain intact.

## Scope and verification

Primary source: [SII downloadable vehicle valuations](https://www.sii.cl/servicios_online/1049-2612.html), [Livianos 2026 XLSX](https://www.sii.cl/servicios_online/tasacion_fiscal_vehiculos/liv2026.xlsx), retrieved December 9, 2026. The workbook identifies itself as supplemented and corrected by Resolution 96, July 21, 2026. SHA-256: `9012e4b3e9e8c42c19f65cff4a2b095bd31cede7f349d1d04e2f0d917a3c5543`.

The source contributes 65,813 valuation rows, model years 1960–2025. Included types: Cabriolet, Camioneta, Comercial, Coupé, Furgón, Hatchback, Minibús, Motor Home, Sedán, Suv and Van. Moto and Cuatrimoto are excluded. No heavy-vehicle or global list is used as evidence for inclusion.

A valuation record establishes a Chilean reference, not a real-time census or a guarantee that a particular vehicle is still circulating. Historical models are intentionally retained for used parts and dismantling. No vehicle-year or part compatibility is inferred.

## Current local supplements

The following Chilean manufacturer catalogs cover recent names absent from the SII model-year snapshot; checked December 9, 2026:

- [Mahindra Chile](https://www.mahindra.cl/): XUV 3XO.
- [JAC Chile](https://www.jacautoschile.cl/modelos/): T9 EV, Refine Cargo, Refine Pasajeros and IGNITE 30X.
- [Changan Chile](https://www.changan.cl/catalogo/): Alsvin Plus, CS15 Plus, CS35 Max, CS55 Plus and Hunter REEV.
- [Haval Chile](https://www.gwm.cl/haval/): H6 GT, H7 Max and Jolion Híbrido.

Existing pairs are deduplicated. International manufacturer pages do not qualify as local evidence. Mahindra's eight options are Genio, KUV100, Pik Up, Quanto, Scorpio, XUV300, XUV500 and XUV 3XO. Thar, Bolero, XUV700 and XUV 7XO are not included.

## Evidence and naming

[chile-vehicle-models.csv](chile-vehicle-models.csv) retains the original SII make/model/type plus a concrete source code and model year for each distinct model/type. Supplement rows identify their Chilean source URL. All public pairs have at least one evidence row.

Source spelling is retained unless an unambiguous existing display name differs only in capitalization, accents, whitespace or punctuation. This keeps existing inventory searchable (e.g. `KUV100`, `PIK-UP` → `Pik Up`, `CITROEN` → `Citroën`). Brand aliases: `KIA MOTORS` → `Kia`, `MERCEDES BENZ` → `Mercedes-Benz`, `AMERICAN MOTORS` → `AMC`, `LYNK CO` → `Lynk & Co`. No fuzzy model matching or inference from engines, trim levels or international models is used.

## Runtime behavior and maintenance

`auto_vehicle_models.chile_source` holds the local evidence URL. `/api/auto/config` returns only rows with local evidence and derives its brands from those rows. Seller-entered custom models remain stored with their listings but do not automatically join the verified selectors. Sellers can still describe a vehicle manually.

Use a new hashed migration for future evidence updates. Do not rewrite migration 033 or 034, delete inventory, or promote seller input automatically. The old global catalog's license and provenance remain in [vehicle-model-sources.md](vehicle-model-sources.md).
