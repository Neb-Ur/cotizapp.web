import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'Mobile demonstration coverage');
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
  // The QA API points at the canonical image URL; serve the exact pending assets.
  await page.route('https://trovio.cl/assets/demo-pieces/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: readFileSync(
        resolve(
          'src/assets/demo-pieces',
          new URL(r.request().url()).pathname.split('/').at(-1)!,
        ),
      ),
    }),
  );
});
async function fit(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
async function login(page: Page) {
  await page.goto('/login?next=%2Fmi-negocio');
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill('mvp-vendor@example.test');
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill('TrovioQA2026!only');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/mi-negocio/);
  await expect(
    page.getByText('Cuenta DEMO · Datos ficticios para pruebas.', {
      exact: false,
    }),
  ).toBeVisible();
}

test('mobile demo filters, repeated pieces, illustrations and detail fit narrow screens', async ({
  page,
}, info) => {
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(
      '/buscar?q=portalon%20DEMO&make=Toyota&model=Yaris&year=2014',
    );
    await expect(page.locator('auto-part-card')).toHaveCount(4);
    await expect(page.locator('.demo-label')).toHaveCount(4);
    await expect(page.locator('.part-image img').first()).toBeVisible();
    await page.locator('.part-image img').first().scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        page
          .locator('.part-image img')
          .first()
          .evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0),
      )
      .toBe(true);
    await fit(page);
    const controls = await page.locator('.filters select').evaluateAll((es) =>
      es
        .filter((e) => e.getClientRects().length)
        .map((e) => ({
          height: e.getBoundingClientRect().height,
          font: getComputedStyle(e).fontSize,
        })),
    );
    expect(controls.every((c) => c.height >= 44 && c.font === '16px')).toBe(
      true,
    );
  }
  await page.screenshot({
    path: `tmp/demo-mobile/${info.project.name}-search.png`,
    fullPage: true,
  });
  for (const condition of [
    'nuevo',
    'buen_estado',
    'con_detalles',
    'en_desarme',
    'para_reparar',
  ]) {
    await page.goto('/buscar?q=DEMO&condition=' + condition);
    await expect(page.locator('auto-part-card').first()).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: 'Condición', exact: true }),
    ).toHaveValue(condition);
    await fit(page);
  }
  await page.goto('/buscar?q=portalon%20DEMO&condition=en_desarme');
  await page.locator('auto-part-card h3 a').first().click();
  await expect(page.getByText('En desarme', { exact: true })).toBeVisible();
  await expect(
    page.getByText('DEMO · Publicación ficticia', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await fit(page);
  await page
    .getByRole('button', { name: 'Agregar a mi cotización', exact: true })
    .click();
  await page.getByRole('link', { name: 'Ver mi lista', exact: true }).click();
  await expect(
    page.getByLabel('Nombre de la pieza', { exact: true }),
  ).toHaveValue('Portalón');
  await fit(page);
  await page.screenshot({
    path: `tmp/demo-mobile/${info.project.name}-list.png`,
    fullPage: true,
  });
});

test('mobile seller signs in, edits a draft, and can reach every modal field without page overflow', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  await expect
    .poll(() => page.locator('.inventory-row').count())
    .toBeGreaterThanOrEqual(16);
  await fit(page);
  await page.screenshot({
    path: `tmp/demo-mobile/${info.project.name}-inventory.png`,
    fullPage: true,
  });
  const row = page.locator('.inventory-row').filter({
    has: page.getByRole('heading', {
      name: 'Alternador en borrador',
      exact: true,
    }),
  });
  await row.getByRole('button', { name: 'Editar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const bounds = await page.locator('.editor-overlay').boundingBox();
  expect(bounds?.x).toBe(0);
  expect(bounds?.y).toBe(0);
  expect(bounds?.width).toBe(360);
  await dialog.getByLabel('Precio final por unidad en CLP').fill('34000');
  await dialog
    .getByRole('combobox', { name: 'Condición', exact: true })
    .selectOption('nuevo');
  await expect(
    dialog.getByRole('combobox', {
      name: 'Estado de publicación',
      exact: true,
    }),
  ).toHaveValue('borrador');
  expect(
    await dialog
      .getByLabel('Precio final por unidad en CLP')
      .evaluate((el) => getComputedStyle(el).fontSize),
  ).toBe('16px');
  await fit(page);
  await dialog
    .getByRole('button', { name: 'Guardar pieza', exact: true })
    .click();
  await expect(
    dialog.getByText('Pieza guardada.', { exact: true }),
  ).toBeVisible();
  await page.locator('.editor-overlay').evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({
    path: `tmp/demo-mobile/${info.project.name}-editor.png`,
  });
  await page.keyboard.press('Escape');
});

test('mobile demo pagination and the new-condition filter remain usable after login', async ({
  page,
}) => {
  await login(page);
  await page.goto('/buscar?q=DEMO');
  await expect(page.locator('auto-part-card')).toHaveCount(24);
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(page.getByText('Página 2', { exact: true })).toBeVisible();
  await expect(page.locator('auto-part-card')).toHaveCount(2);
  await page.getByText('Más filtros', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Condición', exact: true })
    .selectOption('nuevo');
  await page
    .getByRole('button', { name: 'Buscar repuestos', exact: true })
    .click();
  await expect(page.getByText('Página 1', { exact: true })).toBeVisible();
  await expect(page.locator('auto-part-card').first()).toBeVisible();
  await fit(page);
});
