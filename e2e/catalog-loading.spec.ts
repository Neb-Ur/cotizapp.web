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
      page.getByText('Aún no hay repuestos publicados'),
    ).toBeVisible();
    await expect(area.locator('.product-skeleton')).toHaveCount(0);
    await page.unroute('**/api/auto/catalog?**');
  }
});

test('rotates new searches and preserves sponsored results across pages with consent', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'visits-v1'),
  );
  const requests: string[] = [];
  await page.route('**/api/auto/**', async (route) => {
    const url = new URL(route.request().url());
    let data: any = {
      makes: [],
      vehicles: [],
      communes: [],
      systems: [],
      suggestions: {},
    };
    if (url.pathname.endsWith('/catalog')) {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON().consent).toBe('visits-v1');
      const second = url.searchParams.get('page') === '2';
      requests.push(url.searchParams.get('rotation')!);
      data = {
        items: [
          {
            id: second ? 'b' : 'a',
            name: second ? 'Foco derecho' : 'Foco izquierdo',
            sponsored: !second,
            store: { id: 'a', name: 'Local' },
          },
        ],
        donors: [],
        hasMore: !second,
      };
    }
    await route.fulfill({ json: { ok: true, data } });
  });
  await page.goto('/buscar?q=foco');
  await expect(page.getByText('Patrocinado', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Página siguiente', exact:true }).click();
  await expect(page.getByText('Foco derecho', { exact: true })).toBeVisible();
  await expect(page.getByText('Patrocinado', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Página anterior', exact:true }).click();
  await expect(page.getByText('Patrocinado', { exact: true })).toBeVisible();
  expect(requests[0]).toBeTruthy();
  expect(requests).toEqual([requests[0], requests[0], requests[0]]);
  await page.locator('input[name=q]').press('Enter');
  await expect.poll(() => requests.length).toBe(4);
  expect(requests[3]).not.toBe(requests[0]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});
