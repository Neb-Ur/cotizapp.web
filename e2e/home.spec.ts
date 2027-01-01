import { test, expect } from '@playwright/test';

test('home matches the compact discovery layout and preserves search, paging and navigation', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  const consent = page.getByRole('button', {
    name: 'Solo lo necesario',
    exact: true,
  });
  if (await consent.isVisible()) await consent.click();
  await expect(page.locator('.catalog-grid .part-card').first()).toBeVisible();
  await expect(page.locator('.request-feedback')).toBeHidden();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-home-top.png`,
  });
  const cards = page.locator('.catalog-grid .part-card');
  const columns = await page
    .locator('.catalog-grid')
    .evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
    );
  expect(columns).toBe(info.project.name === 'mobile' ? 2 : 4);
  await expect(cards.first().locator('.store-link')).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator('#repuestos h2').scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      cards
        .first()
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-home-results.png`,
  });
  const firstTitle = await cards.first().getByRole('heading').innerText();
  await page.getByRole('button', { name: 'Página siguiente', exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('catalog-pager .picker select').first()).toHaveValue('2');
  await expect(page.locator('.request-feedback')).toBeHidden();
  await page.getByRole('button', { name: 'Página anterior', exact: true }).click();
  await expect(page).toHaveURL(/page=1/);
  await expect(page.locator('.request-feedback')).toBeHidden();
  await page
    .getByLabel('¿Qué repuesto buscas?', { exact: true })
    .fill(firstTitle);
  await page
    .getByRole('button', { name: 'Buscar repuestos', exact: true })
    .click();
  await expect(page).toHaveURL(/q=/);
  await expect(page.locator('.request-feedback')).toBeHidden();
  await expect(cards.first()).toContainText(firstTitle);
  await page
    .getByRole('button', { name: 'Limpiar filtros', exact: true })
    .click();
  await expect(
    page.getByLabel('¿Qué repuesto buscas?', { exact: true }),
  ).toHaveValue('');
  await expect(page.locator('.request-feedback')).toBeHidden();
  await page
    .getByRole('combobox', { name: 'Marca del vehículo', exact: true })
    .selectOption({ label: 'Toyota' });
  await expect(
    page.getByRole('combobox', { name: 'Modelo', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('combobox', { name: 'Modelo', exact: true })
    .selectOption({ label: 'Yaris' });
  await page
    .getByRole('combobox', { name: 'Marca del vehículo', exact: true })
    .selectOption({ label: 'Mahindra' });
  await expect(
    page.getByRole('combobox', { name: 'Modelo', exact: true }),
  ).toHaveValue('');
  await page
    .getByRole('button', { name: 'Limpiar filtros', exact: true })
    .click();
  await expect(page.locator('.request-feedback')).toBeHidden();
  await page.locator('.callout').scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-home-footer.png`,
  });
  await page
    .getByRole('button', { name: 'Preferencias de analítica', exact: true })
    .click();
  await expect(
    page.getByRole('complementary', { name: 'Preferencias de almacenamiento' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Solo lo necesario', exact: true })
    .click();
  await page
    .getByRole('link', { name: 'Crear mi negocio', exact: true })
    .click();
  await expect(page).toHaveURL(/publicar-mi-negocio/);
  expect(errors).toEqual([]);
});
