# Vehicle model reference catalog

Superseded as a public selection list by migration 034 and [Chile-only evidence](chile-vehicle-model-sources.md). The global rows remain stored to preserve historical references, but are not exposed as selectable options without Chilean evidence.

Migration 033 adds 1886 make/model pairs across 99 brands. This is a broad reference list of historical and current models, not a complete Chilean homologation list, inventory, model-year availability, or fitment guarantee. New seller-entered models continue to be registered normally.

## Sources and adaptations

- [Global Car Models](https://github.com/serhatkildaci/global-car-models/tree/44da5c9e5e0f3162d65579033f7a641473308b11), data/models.json, retrieved 2026-12-09; MIT. BMW series and Mercedes-Benz classes translated to Spanish; combined family/chassis descriptions simplified, duplicate Alfa Romeo entries omitted, Ram standardized to RAM.
- Chilean names already present in migration 029 are retained.
- Mahindra historical Chilean names: [service catalog](https://assets.ctfassets.net/6rgkmnd309z8/1gl0TjxmgZwqlZmzjrcGAk/16c2b16869833765e6b9a9cd41c69353/Pauta_MAHINDRA.pdf), [KUV100 technical sheet](https://catalogo.gac-sa.cl/assets/vehiculos/matriz/Portillo/6077/pdf/3.01-Ficha-Tecnica-KUV100-Web.pdf); current international models: [Mahindra Auto](https://auto.mahindra.com/), [Mahindra Chile](https://www.mahindra.cl/). Keep KUV100 spelling so existing demo inventory remains searchable.
- [JAC Chile](https://www.jacautoschile.cl/modelos/), [JS2 technical sheet](https://www.jacautoschile.cl/content/uploads/2024/11/01.-FT-JAC-JS2-14022025.pdf). Engine sizes and equipment trims are not separate models.
- [GWM Chile pickups](https://www.gwm.cl/camionetas/) and [Haval](https://www.gwm.cl/haval/). Existing Great Wall and Haval brand names retained.
- [Changan Chile catalog](https://afd-cdn.changan.cl/catalogo/). Marketing prefix New omitted.

These are bundled snapshots. Selecting a brand filters the catalog already returned by /api/auto/config; it does not contact manufacturers or a third-party API. Only reference rows are inserted, with ON CONFLICT DO NOTHING.

## Upstream license

MIT License

Copyright (c) 2025 Global Car Models

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
