import { test, expect } from '@playwright/test';
test('detail reserves photo space and replaces skeleton on retry without floating feedback', async ({
  page,
}, info) => {
  const catalog = await (
    await fetch('https://trovio.cl/api/auto/catalog')
  ).json();
  const item = catalog.data.items.find((p: any) => p.media?.length);
  const product = await (
    await fetch('https://trovio.cl/api/auto/parts/' + item.id)
  ).json();
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/api/auto/parts/' + item.id, async (r) => {
    await gate;
    await r.fulfill({
      status: 500,
      json: { ok: false, error: { message: 'Error de prueba' } },
    });
  });
  await page.goto('/piezas/' + item.id + '/detalle');
  await expect(page.locator('.detail-loading')).toBeVisible();
  await expect(page.locator('.request-feedback')).toHaveCount(0);
  const placeholder = await page
    .locator('.detail-photo-skeleton')
    .boundingBox();
  expect(placeholder!.height).toBeGreaterThan(200);
  await page.screenshot({
    path: `tmp/detail-loading/${info.project.name}.png`,
  });
  release();
  await expect(page.getByRole('alert')).toContainText('Error de prueba');
  await expect(page.locator('.detail-loading')).toHaveCount(0);
  await page.unroute('**/api/auto/parts/' + item.id);
  await page.route('**/api/auto/parts/' + item.id, (r) =>
    r.fulfill({ json: product }),
  );
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: product.data.name,
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('.detail-loading')).toHaveCount(0);
  const photo = await page.locator('.gallery > a').first().boundingBox();
  expect(Math.abs(photo!.height - placeholder!.height)).toBeLessThan(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});
