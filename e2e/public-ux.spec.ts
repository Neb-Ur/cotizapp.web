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
  const input = page.getByRole('combobox', {name: '¿Qué repuesto buscas?'});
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

test('catalog failure stays distinct from no matches and supports retry', async ({ page }) => {
  await page.route('**/api/auto/catalog**', route => route.fulfill({
    status: 503, json: {ok: false, message: 'Servicio temporalmente interrumpido'},
  }), {times: 1});
  await page.goto('/buscar?q=motor');
  await expect(page.locator('.catalog-results [role=alert]')).toBeVisible();
  await expect(page.locator('.catalog-empty')).toHaveCount(0);
  await page.getByRole('button', {name: 'Reintentar'}).click();
  await expect(page.locator('.catalog-empty')).toContainText('Sin coincidencias');
  await expect(page.locator('input[name=q]')).toHaveValue('motor');
});

test('password control stays centered and keyboard operable', async ({page}) => {
  for (const path of ['/login', '/publicar-mi-negocio']) {
    await page.goto(path);
    const input = page.locator('.password-field input');
    const toggle = page.getByRole('button', {name: 'Mostrar contraseña'});
    await expect(toggle).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const center = async (element: typeof input) => {
      const rect = (await element.boundingBox())!;
      return rect.y + rect.height / 2;
    };
    expect(Math.abs(await center(input) - await center(toggle))).toBeLessThanOrEqual(1);
    await input.focus();
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(input).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', {name: 'Ocultar contraseña'})).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(input).toHaveAttribute('type', 'password');
  }
});

test('shared autocomplete accepts free text, suggestions and linked vehicle filters', async ({page}) => {
  await page.route('**/api/auto/config', r => r.fulfill({json:{ok:true,data:{
    makes:['Toyota','Subaru'], vehicles:[{make:'Toyota',model:'Yaris'}], suggestions:{},
  }}}));
  await page.goto('/');
  await expect(page.locator('.catalog-empty')).toBeVisible();
  await expect(page.locator('a[href*="demo-repuestos"], .popular-parts')).toHaveCount(0);
  const q = page.getByRole('combobox',{name:'¿Qué repuesto buscas?'});
  const make = page.getByRole('combobox',{name:'Marca del vehículo'});
  const model = page.getByRole('combobox',{name:'Modelo',exact:true});
  await q.fill('capo');
  await page.getByRole('option',{name:'Capó',exact:true}).click();
  await expect(q).toHaveValue('Capó');
  await expect(model).toBeDisabled();
  await make.fill('toy');
  await expect(page.getByRole('listbox')).toHaveCount(1);
  await make.press('ArrowDown');
  await make.press('Enter');
  await expect(make).toHaveValue('Toyota');
  await model.click();
  await page.getByRole('option',{name:'Yaris'}).click();
  await expect(model).toHaveValue('Yaris');
  await make.fill('');
  await expect(model).toHaveValue('');
  await expect(model).toBeDisabled();
  await make.press('Escape');
  await q.fill('OEM-XZ123');
  await q.press('Enter');
  await expect(page).toHaveURL(/q=OEM-XZ123/);
  await expect(page.locator('#repuestos')).toBeFocused();
  // Return to the search form after navigation scrolls to the results anchor.
  await expect(page.locator('#repuestos')).toBeInViewport();
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await expect(q).toBeInViewport();
  await q.click();
  await q.fill('mot');
  await page.getByRole('button', {name:'Buscar «mot»'}).click();
  await expect(page).toHaveURL(/q=mot&/);
  await expect(page.locator('#repuestos')).toBeFocused();
});
