import { test, expect, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync('e2e/fixtures/store-contact.json', 'utf8')).data;
const variants = [
  { founder: true, verified: true },
  { founder: true, verified: false },
  { founder: false, verified: true },
  { founder: false, verified: false },
];
const parts = variants.map((flags, i) => ({
  ...fixture,
  id: 'fixture-part-' + i,
  name: 'Foco de prueba ' + i,
  store: { ...fixture.store, ...flags, id: 'fixture-store-' + i, name: 'Local ' + i, type: 'desarmaduria' },
  media: [{ id: 'image', url: '/assets/demo-pieces/foco.svg', thumbnail_url: '/assets/demo-pieces/foco.svg' }],
}));
const donors = variants.map((flags, i) => ({
  ...flags, id: 'fixture-car-' + i, make: 'Toyota', model: 'Yaris', year: 2014 + i,
  business_name: 'Local ' + i, commune: 'Maipú', city: 'Santiago', region: 'Metropolitana',
  part_count: 1, thumbnail_url: '/assets/demo-pieces/carroceria.svg',
}));

async function checkSeal(seal: Locator, flags: typeof variants[number]) {
  await expect(seal.locator('.founder-seal')).toHaveCount(flags.founder ? 1 : 0);
  await expect(seal.locator('.verified-seal')).toHaveText(flags.verified ? 'Negocio verificado' : 'Sin verificar');
  if (flags.founder) {
    await expect(seal.locator('.founder-seal')).toHaveText('Negocio fundador');
    await expect(seal.locator('.founder-seal')).toHaveCSS('background-color', 'rgb(21, 43, 62)');
    await expect(seal.locator('.founder-seal svg')).toHaveCSS('color', 'rgb(255, 122, 0)');
  }
  await expect(seal.locator('.verified-seal')).toHaveCSS('background-color', flags.verified ? 'rgb(221, 246, 239)' : 'rgb(255, 241, 214)');
  expect(await seal.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

test('independent badges in the catalog and product and donor details', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('trovio.analytics', 'no'));
  await page.route('**/api/auto/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: any = { makes: [], vehicles: [], communes: [], systems: [], suggestions: {}, sellerPlans: [] };
    if (path.endsWith('/catalog')) data = { items: parts, donors, hasMore: false };
    if (path.includes('/parts/')) data = parts.find(p => path.endsWith('/' + p.id));
    if (path.includes('/donors/')) {
      const i = donors.findIndex(d => path.endsWith('/' + d.id));
      data = { ...donors[i], details: {}, media: [], store: parts[i].store, parts: [parts[i]] };
    }
    if (path.endsWith('/ratings')) data = { items: [], total: 0 };
    await route.fulfill({ json: { ok: true, data } });
  });

  for (const width of info.project.name === 'mobile' ? [320, 390, 430] : [1360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/buscar?q=foco');
    for (const [i, flags] of variants.entries()) {
      const part = page.locator('.part-card').filter({ hasText: 'Foco de prueba ' + i });
      const donor = page.locator('.donor-card').filter({ hasText: 'Local ' + i });
      await checkSeal(part.locator('store-seal'), flags);
      await checkSeal(donor.locator('store-seal'), flags);
      if (flags.founder) {
        await expect(part.locator('.founder-seal .seal-prefix')).toHaveCSS('position', width <= 760 ? 'absolute' : 'static');
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `tmp/store-seals/catalog-${width}.png`, fullPage: true });
  }
  for (const [i, flags] of variants.entries()) {
    await page.goto('/piezas/' + parts[i].id + '/detalle');
    await checkSeal(page.locator('.product-detail store-seal').first(), flags);
    await page.goto('/autos/' + donors[i].id + '/detalle');
    await checkSeal(page.locator('store-seal').first(), flags);
  }
});
