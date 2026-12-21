import { test, expect, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
  await page.route('**/api/auto/catalog?**', (r) =>
    r.fulfill({
      json: { ok: true, data: { items: [], donors: [], hasMore: false } },
    }),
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
          limits: { lines: 10, recipients: 5, photos: 3 },
          mail: { configured: false },
        },
      },
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('desktop navigation stays in the header without a menu button or extra band', async ({
  page,
}) => {
  for (const width of [1360, 1024, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(
      page.getByRole('button', { name: 'Abrir menú', exact: true }),
    ).toBeHidden();
    const nav = page.getByRole('navigation', {
      name: 'Navegación principal',
      exact: true,
    });
    await expect(
      nav.getByRole('link', { name: 'Buscar repuestos', exact: true }),
    ).toBeVisible();
    const metrics = await page.locator('.site-header').evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }));
    expect(metrics.height).toBeLessThanOrEqual(90);
    expect(metrics.overflow).toBe(false);
    const logo = await page.locator('.header-row .wordmark').boundingBox(),
      navigation = await nav.boundingBox();
    expect(
      Math.abs(
        logo!.y + logo!.height / 2 - (navigation!.y + navigation!.height / 2),
      ),
    ).toBeLessThan(12);
  }
});

test('mobile drawer opens from the left, contains keyboard focus and closes with Escape or backdrop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const trigger = page.getByRole('button', { name: 'Abrir menú', exact: true });
  await expect(trigger).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: 'Navegación principal', exact: true }),
  ).toBeHidden();
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Navegación', exact: true });
  await expect(dialog).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(
    dialog.getByRole('button', { name: 'Cerrar menú', exact: true }),
  ).toBeFocused();
  await expect
    .poll(async () => Math.round((await dialog.boundingBox())!.x))
    .toBe(0);
  expect((await dialog.boundingBox())!.width).toBeLessThan(390);
  await expect(page.locator('main')).toHaveAttribute('inert', '');
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    'hidden',
  );
  const first = dialog.getByRole('link', {
    name: 'Trovio, inicio',
    exact: true,
  });
  await first.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(
    dialog.getByRole('link', { name: 'Ingresar', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('main')).not.toHaveAttribute('inert', '');
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    'hidden',
  );
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.locator('.nav-backdrop').click({ position: { x: 380, y: 300 } });
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('mobile navigation closes on route changes and releases the page when returning to desktop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const trigger = page.getByRole('button', { name: 'Abrir menú', exact: true });
  await trigger.click();
  await page
    .getByRole('navigation', { name: 'Navegación móvil', exact: true })
    .getByRole('link', { name: 'Buscar repuestos', exact: true })
    .click();
  await expect(page).toHaveURL(/\/buscar/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.setViewportSize({ width: 1360, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeHidden();
  await expect(
    page.getByRole('navigation', { name: 'Navegación principal', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    'hidden',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test('catalog filters fit narrow screens and can be applied from the expanded panel', async ({
  page,
}) => {
  await open(page);
  await page.locator('.filter-actions summary').click();
  for (const width of [320, 360, 390, 768, 1360]) {
    await page.setViewportSize({ width, height: 820 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(
      page.getByRole('button', { name: 'Aplicar filtros' }),
    ).toBeVisible();
  }
  await page.locator('[name="year"]').fill('2020');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/year=2020/);
});
