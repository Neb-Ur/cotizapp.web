import { test, expect } from '@playwright/test';

test('catalog loading stays inside products and clears on success or retry', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'iphone');
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
  await page.route('**/api/auto/config', (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          makes: [],
          vehicles: [],
          communes: [],
          systems: [],
          suggestions: {},
        },
      },
    }),
  );
  for (const path of ['/', '/buscar', '/repuestos']) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route('**/api/auto/catalog?**', async (r) => {
      await gate;
      await r.fulfill({
        status: 500,
        json: { ok: false, error: { message: 'Error de prueba' } },
      });
    });
    await page.goto(path);
    const area = page.locator('.catalog-results');
    await expect(area.locator('.product-skeleton')).toHaveCount(8);
    await expect(page.locator('.request-feedback')).toHaveCount(0);
    await expect(page.locator('.request-progress')).toHaveCount(0);
    await area.scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    if (path === '/')
      await page.screenshot({ path: `tmp/loading/${info.project.name}.png` });
    release();
    await expect(area.getByRole('alert')).toContainText('Error de prueba');
    await expect(area.locator('.product-skeleton')).toHaveCount(0);
    await page.unroute('**/api/auto/catalog?**');
    await page.route('**/api/auto/catalog?**', (r) =>
      r.fulfill({
        json: { ok: true, data: { items: [], donors: [], hasMore: false } },
      }),
    );
    await area.getByRole('button', { name: 'Reintentar', exact: true }).click();
    await expect(
      page.getByText('Todavía no encontramos esa pieza'),
    ).toBeVisible();
    await expect(area.locator('.product-skeleton')).toHaveCount(0);
    await page.unroute('**/api/auto/catalog?**');
  }
});
