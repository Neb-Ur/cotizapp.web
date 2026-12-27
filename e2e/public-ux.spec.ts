import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, baseURL }) => {
  test.skip(!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname));
  await page.addInitScript(() => localStorage.setItem('trovio.analytics', 'no'));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const data = url.pathname.endsWith('/catalog')
      ? {items: [], donors: [], hasMore: false}
      : {makes: [], vehicles: [], suggestions: {}, territories: []};
    return route.fulfill({json: {ok: true, data}});
  });
});

test('keyboard search identifies empty catalog, results and removable filters', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero-kicker')).toContainText('Repuestos automotrices');
  await expect(page.locator('.catalog-empty')).toContainText('Aún no hay repuestos publicados');
  await expect(page.locator('.pagination')).toHaveCount(0);
  const input = page.getByRole('searchbox');
  await input.focus();
  await page.keyboard.press('Tab');
  const submit = page.getByRole('button', {name:'Buscar repuestos',exact:true});
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('motor');
  await page.keyboard.press('Enter');
  await expect(page.locator('.catalog-empty')).toContainText('Sin coincidencias');
  await expect(page.locator('#repuestos')).toBeFocused();
  await page.getByRole('button', {name:'Quitar Pieza motor'}).click();
  await expect(page.locator('.catalog-empty')).toContainText('Aún no hay repuestos publicados');
});

test('support validates input, preserves it on failure and confirms a retry', async ({page}) => {
  let requests = 0;
  await page.route('**/api/auto/support', (route) => {
    requests++;
    return requests === 1
      ? route.fulfill({status: 503, json:{ok:false,error:{message:'Error simulado'}}})
      : route.fulfill({json:{ok:true,data:{reference:'LOCAL'}}});
  });
  await page.goto('/contacto');
  const form = page.locator('.support-form');
  const submit = form.getByRole('button', {name:'Enviar a soporte'});
  await submit.click();
  await expect(form.locator('[name=name]')).toBeFocused();
  await form.locator('[name=name]').fill('Local');
  await form.locator('[name=email]').fill('local@example.test');
  await form.locator('textarea').fill('Necesito ayuda con el buscador');
  await form.getByRole('checkbox').check();
  await submit.click();
  await expect(page.getByText('Error simulado')).toBeVisible();
  await expect(form.locator('textarea')).toHaveValue('Necesito ayuda con el buscador');
  await submit.click();
  await expect(page.getByText(/Referencia LOCAL/)).toBeVisible();
  await expect(form.locator('textarea')).toHaveValue('');
  expect(requests).toBe(2);
});
