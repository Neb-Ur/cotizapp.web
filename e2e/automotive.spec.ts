import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
const sharp = createRequire(process.cwd() + '/functions/package.json')('sharp');
const password = 'TrovioQA2026!only';
async function open(page: Page, path = '/') {
  await page.route(
    'https://images.trovio-validation.test/**',
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      const response = await page.request.get(
        'http://127.0.0.1:5011/validation-media' + path,
      );
      await route.fulfill({ response });
    },
  );
  await page.goto(path);
  const consent = page.getByRole('button', {
    name: 'Solo lo necesario',
    exact: true,
  });
  if (await consent.isVisible()) await consent.click();
}
async function login(page: Page, who: string, next: string) {
  await open(page, '/login?next=' + encodeURIComponent(next));
  await page
    .getByLabel('Correo electrónico', { exact: true })
    .fill(who + '@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(next.split('?')[0].replaceAll('/', '\\/') + '(?:\\?|$)'),
  );
}
test('seller creates a donor, validates batch publishing, saves drafts and manages a standalone piece', async ({
  page,
}, info) => {
  await login(page, 'mvp-vendor', '/mi-negocio');
  await expect(
    page.getByRole('heading', {
      name: 'Desarmaduría de validación',
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Agregar auto donante', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Marca', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año', { exact: true }).fill('2014');
  const donorCode = 'QA-' + info.project.name + '-' + Date.now();
  await expect(
    dialog.getByLabel('Código interno', { exact: true }),
  ).toHaveCount(0);
  await dialog.getByLabel('Versión', { exact: true }).fill(donorCode);
  await dialog
    .getByRole('combobox', { name: 'Transmisión', exact: true })
    .click();
  await page.getByRole('option', { name: 'Manual', exact: true }).click();
  await dialog.getByLabel('VIN', { exact: false }).fill('JH4KA8260MC000001');
  await dialog
    .getByRole('combobox', { name: 'Publicación', exact: true })
    .selectOption('publicado');
  await dialog
    .getByRole('button', { name: 'Guardar y cargar piezas', exact: true })
    .click();
  const batch = page.getByRole('dialog');
  await batch
    .getByRole('checkbox', { name: 'Seleccionar todo', exact: true })
    .check();
  const batchList = batch.locator('.batch-list');
  expect(
    await batchList.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await batch.locator('.batch-piece').first().locator('summary').click();
  await batchList.locator('.batch-piece').first().scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-batch.png`,
  });
  await batch
    .getByRole('combobox', { name: 'Estado de Portalón', exact: true })
    .click();
  await expect(
    page.getByRole('listbox', { name: 'Estado de Portalón' }),
  ).toBeVisible();
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-dropdown.png`,
  });
  await page.getByRole('option', { name: 'Buen estado', exact: true }).click();
  await batch
    .getByRole('checkbox', { name: 'Seleccionar todo', exact: true })
    .uncheck();
  await batch.getByLabel('Buscar repuesto', { exact: true }).fill('alternador');
  await batch
    .getByRole('checkbox', { name: 'Alternador', exact: true })
    .check();
  await expect(batch.locator('.batch-piece')).toHaveCount(1);
  await batch.getByLabel('Buscar repuesto', { exact: true }).fill('');
  await batch.getByRole('checkbox', { name: 'Culata', exact: true }).check();
  await batch
    .getByLabel('Precio de Alternador', { exact: true })
    .fill('100000');
  await batch.getByRole('checkbox', { name: 'Portalón', exact: true }).check();
  await batch.getByLabel('Precio de Portalón', { exact: true }).fill('100000');
  await batch
    .getByRole('checkbox', { name: 'Alternador', exact: true })
    .uncheck();
  await batch.evaluate((el) => {
    el.closest('.editor-overlay')!.scrollTop = 0;
  });
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-accordion.png`,
    animations: 'disabled',
  });
  await batch
    .getByRole('checkbox', { name: 'Portalón', exact: true })
    .uncheck();
  await batch
    .getByRole('checkbox', { name: 'Alternador', exact: true })
    .check();
  await batch.getByRole('checkbox', { name: 'Culata', exact: true }).uncheck();
  await batch
    .getByRole('button', { name: '+ Agregar otra pieza', exact: true })
    .click();
  await expect(
    batch.getByLabel('Precio de Alternador', { exact: true }),
  ).toBeEnabled();
  await batch
    .getByRole('button', { name: /^Guardar y publicar \(\d+\)$/ })
    .click();
  await expect(batch.getByRole('alert')).toContainText('Completa nombre');
  await batch
    .getByRole('button', { name: 'Guardar como borrador', exact: true })
    .click();
  await expect(
    page.getByText('0 piezas publicadas y 2 borradores guardados.'),
  ).toBeVisible();
  const donorRow = page
    .getByRole('table', { name: 'Autos donantes' })
    .getByRole('row')
    .filter({ hasText: 'Toyota Yaris 2014' })
    .first();
  await donorRow
    .getByRole('button', { name: 'Ver piezas de Toyota Yaris 2014' })
    .click();
  const parts = page.getByRole('table', { name: 'Piezas', exact: true });
  await expect(parts.getByRole('row')).toHaveCount(3);
  await expect(
    parts.getByRole('row').filter({ hasText: 'Alternador' }),
  ).toBeVisible();
  await page.getByLabel('Origen').selectOption('');
  await page
    .getByRole('button', { name: 'Agregar pieza suelta', exact: true })
    .click();
  const part = page.getByRole('dialog');
  const name = 'Radiador QA ' + info.project.name + ' ' + Date.now();
  await part
    .getByRole('combobox', { name: 'Nombre de la pieza 1', exact: true })
    .fill(name);
  await part.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await part.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await part.getByLabel('Año del vehículo', { exact: true }).fill('2014');
  await part.getByLabel('Precio de la pieza 1', { exact: true }).fill('45000');
  await part.getByLabel('Cantidad de la pieza 1', { exact: true }).fill('3');
  const png = await sharp({
    create: { width: 120, height: 90, channels: 3, background: '#46bd98' },
  })
    .png()
    .toBuffer();
  await part
    .getByLabel('Foto 1 de la pieza 1', { exact: true })
    .setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await expect(part.locator('.loose-photo-image')).toHaveCount(1);
  await part
    .getByRole('button', { name: 'Guardar y publicar 1 pieza', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: '1 pieza publicada.' }),
  ).toBeVisible();
  await page.getByLabel('Buscar en mi inventario').fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await page.getByLabel('Origen').selectOption('loose');
  await expect(
    row.getByText('Pieza suelta').filter({ visible: true }),
  ).toBeVisible();
  await row.getByRole('button', { name: 'Ampliar foto de ' + name }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Vista ampliada de la foto' })
      .getByRole('img'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar foto' }).click();
  await row.getByRole('button', { name: 'Acciones para ' + name }).click();
  await page.getByRole('button', { name: 'Marcar vendida' }).click();
  await expect(
    page.getByText('Pieza marcada como vendida y retirada de los resultados.'),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', {
      name: 'Desarmaduría de validación',
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-inventory.png`,
    fullPage: true,
  });
  await page.getByLabel('Buscar en mi inventario').fill('');
  const cars = page.getByRole('table', { name: 'Autos donantes' });
  const car = cars
    .getByRole('row')
    .filter({ hasText: 'Toyota Yaris 2014' })
    .first();
  await car
    .getByRole('button', { name: 'Acciones para Toyota Yaris 2014' })
    .click();
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: 'Archivar auto y piezas', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Auto y piezas archivados.' }),
  ).toBeVisible();
  await expect(car).toContainText('Archivado');
  await car
    .getByRole('button', { name: 'Acciones para Toyota Yaris 2014' })
    .click();
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: 'Eliminar auto y piezas', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Auto y piezas eliminados.' }),
  ).toBeVisible();
});

test('direct business signup verifies email and admin blocks and unblocks without losing inventory', async ({
  browser,
  page,
}, info) => {
  const nonce = Date.now().toString(),
    name = 'Negocio directo ' + info.project.name + ' ' + nonce;
  const email = 'negocio-' + nonce + '@example.test';
  const digits = String(10000000 + Number(nonce.slice(-7)));
  const remainder =
    11 -
    ([...digits]
      .reverse()
      .reduce((sum, n, i) => sum + Number(n) * (2 + (i % 6)), 0) %
      11);
  const rut =
    digits +
    '-' +
    (remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder));
  await open(page, '/publicar-mi-negocio');
  await page
    .getByLabel('Nombre completo del responsable', { exact: true })
    .fill('Responsable de validación');
  await page.getByLabel('RUT del responsable', { exact: true }).fill(rut);
  await page.getByLabel('Correo electrónico', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByLabel('Nombre del negocio', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Región', exact: true }).selectOption('Metropolitana de Santiago');
  await page
    .getByRole('combobox', { name: 'Tipo de negocio', exact: true })
    .selectOption('repuestera');
  await page
    .getByLabel('Dirección del negocio', { exact: true })
    .fill('Dirección de fixture 123');
  await page
    .getByRole('combobox', { name: 'Comuna', exact: true })
    .selectOption('Santiago');
  await page.getByLabel('Ciudad', { exact: true }).fill('Santiago');
  await page
    .getByLabel('Teléfono del negocio', { exact: true })
    .fill('56912345678');
  await page.locator('input[name=link]').fill('https://example.test/perfil');
  await page.getByRole('checkbox', { name: /Soy el responsable/ }).check();
  await page
    .getByRole('checkbox', { name: /Acepto los términos de publicación/ })
    .check();
  await page
    .getByRole('button', { name: 'Crear mi negocio', exact: true })
    .click();
  await expect(page).toHaveURL(/verificar-correo/);
  const before = (await (await page.request.get('/api/auto/stores')).json())
    .data;
  expect(before.some((s: any) => s.name === name)).toBe(false);
  await page.goto('/mi-negocio');
  await expect(page).toHaveURL(/verificar-correo/);
  const codes = await (
    await page.request.get(
      'http://127.0.0.1:9099/emulator/v1/projects/cotizapp-d71c8/oobCodes',
    )
  ).json();
  const verification = codes.oobCodes.find(
    (c: any) => c.email === email && c.requestType === 'VERIFY_EMAIL',
  );
  expect(verification).toBeTruthy();
  expect(
    (
      await page.request.post(
        'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=local-test',
        { data: { oobCode: verification.oobCode } },
      )
    ).status(),
  ).toBe(200);
  await page
    .getByRole('button', { name: 'Ya verifiqué mi correo', exact: true })
    .click();
  await expect(page).toHaveURL(/mi-negocio/);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  const store = (
    await (await page.request.get('/api/auto/stores')).json()
  ).data.find((s: any) => s.name === name);
  expect(store).toBeTruthy();
  expect(store.emailVerified).toBe(true);
  expect(store.verified).toBe(false);
  expect(JSON.stringify(store)).not.toContain(rut);
  expect(JSON.stringify(store)).not.toContain('Responsable de validación');
  expect(JSON.stringify(store)).not.toContain(email);
  await page
    .getByRole('button', { name: 'Agregar pieza suelta', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('combobox', { name: 'Nombre de la pieza 1', exact: true })
    .fill('Pieza registro directo ' + nonce);
  await dialog.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año del vehículo', { exact: true }).fill('2014');
  await dialog
    .getByRole('button', { name: 'Guardar y publicar 1 pieza', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: '1 pieza publicada.' }),
  ).toBeVisible();
  const context = await browser.newContext({
    viewport: info.project.use.viewport,
  });
  const admin = await context.newPage();
  await login(admin, 'mvp-admin', '/admin');
  const card = admin.locator('article.panel').filter({ hasText: name });
  await expect(card).toContainText(rut);
  const block = admin.waitForResponse(
    (r) =>
      r.url().includes('/api/auto/admin/stores/') &&
      r.request().method() === 'PUT',
  );
  admin.once('dialog', (d) => d.accept('Reporte ficticio de QA'));
  await card
    .getByRole('button', { name: 'Bloquear tienda', exact: true })
    .click();
  expect((await block).status()).toBe(200);
  expect(
    (await page.request.get('/api/auto/stores/' + store.id)).status(),
  ).toBe(404);
  await page.reload();
  await expect(
    page.getByText(/El negocio fue bloqueado por administración/),
  ).toBeVisible();
  const unblock = admin.waitForResponse(
    (r) =>
      r.url().includes('/api/auto/admin/stores/') &&
      r.request().method() === 'PUT',
  );
  admin.once('dialog', (d) => d.accept('Revisión ficticia resuelta'));
  await card
    .getByRole('button', { name: 'Desbloquear tienda', exact: true })
    .click();
  expect((await unblock).status()).toBe(200);
  const restored = await page.request.get('/api/auto/stores/' + store.id);
  expect(restored.status()).toBe(200);
  expect((await restored.json()).data.inventory.items.length).toBe(1);
  expect(
    (await page.request.get('/api/auto/invitation?token=retired')).status(),
  ).toBe(410);
  await page.reload();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-self-service.png`,
    fullPage: true,
  });
  await context.close();
});

test('independent portalones filter by exact vehicle, condition and price, with explicit broader search', async ({
  page,
}, info) => {
  const suffix = `${info.project.name} ${Date.now()}`;
  const name = `Portalón filtros ${suffix}`;
  const ids: string[] = [];
  for (const [who, condition, price, description] of [
    ['mvp-vendor', 'buen_estado', 120000, 'Incluye vidrio'],
    ['mvp-other', 'con_detalles', 80000, 'Abolladura pequeña en esquina'],
  ] as const) {
    const auth = await page.request.post(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-validation-key',
      {
        data: {
          email: who + '@example.test',
          password,
          returnSecureToken: true,
        },
      },
    );
    expect(auth.ok()).toBe(true);
    const token = (await auth.json()).idToken;
    const id = crypto.randomUUID();
    ids.push(id);
    const response = await page.request.put('/api/auto/inventory/parts', {
      headers: { Authorization: 'Bearer ' + token },
      data: {
        parts: [
          {
            id,
            revision: 0,
            name,
            condition,
            price,
            description,
            availability: 'disponible',
            state: 'publicado',
            vehicle: { make: 'Toyota', model: 'Yaris', year: 2014 },
          },
        ],
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  await open(page, '/buscar?q=' + encodeURIComponent(name));
  await expect(page.locator('auto-part-card')).toHaveCount(2);
  await page
    .getByRole('combobox', { name: 'Marca del vehículo', exact: true })
    .selectOption('Toyota');
  await page
    .getByRole('combobox', { name: 'Modelo', exact: true })
    .selectOption('Yaris');
  await page.getByText('Más filtros', { exact: true }).click();
  await page.getByLabel('Año del vehículo', { exact: true }).fill('2014');
  await page
    .getByRole('combobox', { name: 'Condición', exact: true })
    .selectOption('con_detalles');
  await page.getByLabel('Precio máximo CLP', { exact: true }).fill('90000');
  await page
    .getByRole('button', { name: 'Buscar repuestos', exact: true })
    .click();
  await expect(page.locator('auto-part-card')).toHaveCount(1);
  await expect(page.locator('auto-part-card')).toContainText(
    'Abolladura pequeña',
  );
  await expect(page.locator('auto-part-card')).toContainText('Con detalles');
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Condición', exact: true }),
  ).toHaveValue('con_detalles');
  await expect(page.locator('auto-part-card')).toHaveCount(1);
  await page.getByLabel('Año del vehículo', { exact: true }).fill('2015');
  await page
    .getByRole('button', { name: 'Buscar repuestos', exact: true })
    .click();
  await expect(
    page.getByText('Todavía no encontramos esa pieza'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Buscar sin el año' }).click();
  await expect(page.locator('auto-part-card')).toHaveCount(1);
  await page
    .getByRole('combobox', { name: 'Marca del vehículo', exact: true })
    .selectOption('Kia');
  await expect(
    page.getByRole('combobox', { name: 'Modelo', exact: true }),
  ).toHaveValue('');
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Marca del vehículo', exact: true }),
  ).toHaveValue('');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-simple-search.png`,
    fullPage: true,
  });
});

test('seller updates the business profile and phone directly while retaining address privacy', async ({
  page,
}, info) => {
  await login(page, 'mvp-vendor', '/mi-negocio?tab=profile');
  await expect(
    page.getByRole('heading', { name: 'Perfil del negocio', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Editar perfil', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Teléfono del negocio', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Editar perfil', exact: true })
    .click();
  await page
    .getByLabel('Nombre del negocio', { exact: true })
    .fill('Desarmaduría de validación');
  await page
    .getByLabel('Teléfono del negocio', { exact: true })
    .fill('+56 9 8765 4321');
  await page.getByRole('combobox', { name: 'Región', exact: true }).selectOption('Metropolitana de Santiago');
  await page
    .getByRole('combobox', { name: 'Comuna', exact: true })
    .selectOption('Maipú');
  await page.getByLabel('Ciudad', { exact: true }).fill('Santiago');
  await page
    .getByLabel('Dirección del negocio', { exact: true })
    .fill('Avenida local de prueba 456');
  await page
    .getByLabel('Sitio web o perfil del negocio', { exact: false })
    .fill('https://example.test/desarmaduria');
  await page.getByLabel('Este número recibe WhatsApp', { exact: true }).check();
  await page
    .getByLabel('Mostrar la dirección en la ficha pública', { exact: true })
    .uncheck();
  for (const label of ['Horario', 'Marcas atendidas', 'Modalidad de retiro'])
    await expect(page.getByLabel(label)).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Guardar cambios', exact: true })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Perfil del negocio actualizado.' }),
  ).toBeVisible();
  const profile = page.locator('.business-profile');
  await expect(profile).toContainText('56987654321');
  await expect(profile).toContainText('Avenida local de prueba 456');
  await expect(profile).toContainText('Dirección privada');
  await expect(profile).not.toContainText('pendiente de revisión');
  await expect(profile).not.toContainText('Horario');
  const stores = await page.request.get('/api/auto/stores');
  const { data } = await stores.json();
  const store = data.find((s: any) => s.name === 'Desarmaduría de validación');
  expect(store.phone).toBe('56987654321');
  expect(store.region).toBe('Metropolitana de Santiago');
  expect(store.city).toBe('Santiago');
  expect(store.commune).toBe('Maipú');
  expect(store.profile.address).toBe('');
  await page.reload();
  await expect(page.locator('.business-profile')).toContainText('56987654321');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-business-profile.png`,
    fullPage: true,
  });
});

test('seller adds multiple standalone pieces for one vehicle with common defaults, photos and no donor', async ({
  page,
}, info) => {
  await login(page, 'mvp-vendor', '/mi-negocio');
  await expect(
    page.getByRole('table', { name: 'Autos donantes', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.request-feedback')).toBeHidden();
  const donorsBefore = await page
    .getByRole('table', { name: 'Autos donantes', exact: true })
    .getByRole('row')
    .count();
  await page
    .getByRole('button', { name: 'Agregar pieza suelta', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Agregar repuestos',
    exact: true,
  });
  await dialog.getByRole('tab', { name: 'Varias piezas', exact: true }).click();
  await dialog.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año del vehículo', { exact: true }).fill('2018');
  await dialog
    .getByLabel('VIN del vehículo', { exact: true })
    .fill('JH4KA8260MC000001');
  await dialog.locator('.loose-common > summary').click();
  await dialog
    .locator('.loose-common')
    .getByLabel('Precio unitario CLP', { exact: true })
    .fill('45000');
  await dialog
    .locator('.loose-common')
    .getByLabel('Cantidad', { exact: true })
    .fill('2');
  await dialog.locator('.loose-common > summary').click();
  const nonce = Date.now().toString();
  await dialog
    .getByRole('combobox', { name: 'Nombre de la pieza 1', exact: true })
    .fill('Alternador ' + nonce);
  await dialog
    .getByLabel('Precio de la pieza 1', { exact: true })
    .fill('50000');
  await dialog
    .getByRole('button', { name: 'Agregar piezas', exact: true })
    .click();
  await dialog
    .getByRole('combobox', { name: 'Nombre de la pieza 2', exact: true })
    .fill('Radiador ' + nonce);
  await expect(
    dialog.getByLabel('Precio de la pieza 2', { exact: true }),
  ).toHaveValue('45000');
  await dialog
    .locator('.loose-row')
    .nth(1)
    .getByRole('button', { name: 'Duplicar', exact: true })
    .click();
  await expect(dialog.locator('.loose-row')).toHaveCount(3);
  await dialog
    .locator('.loose-row')
    .nth(2)
    .getByRole('button', { name: 'Eliminar', exact: true })
    .click();
  await expect(dialog.locator('.loose-row')).toHaveCount(2);
  await dialog.locator('.loose-row').nth(1).locator('summary').click();
  await dialog.getByLabel('Precio de la pieza 2', { exact: true }).fill('');
  await dialog
    .getByRole('combobox', { name: 'Condición de la pieza 2', exact: true })
    .click();
  await page.getByRole('option', { name: 'Con detalles', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'Guardar y publicar 2 piezas', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('Revisa las piezas');
  await dialog
    .locator('.loose-row')
    .nth(1)
    .getByLabel('Descripción y defectos conocidos', { exact: true })
    .fill('Aleta con desgaste superficial');
  await dialog
    .locator('.loose-row')
    .nth(1)
    .getByRole('button', { name: 'Listo', exact: true })
    .click();
  await dialog.locator('.loose-row').first().locator('summary').click();
  const png = await sharp({
    create: { width: 120, height: 90, channels: 3, background: '#46bd98' },
  })
    .png()
    .toBuffer();
  await dialog
    .getByLabel('Foto 1 de la pieza 1', { exact: true })
    .setInputFiles({
      name: 'alternador.png',
      mimeType: 'image/png',
      buffer: png,
    });
  await expect(dialog.locator('.loose-summary dd').last()).toHaveText('4');
  await dialog.evaluate((el) => {
    el.closest('.editor-overlay')!.scrollTop = 0;
  });
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-loose-multiple.png`,
    animations: 'disabled',
  });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog
    .locator('.loose-row')
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-loose-row.png`,
    animations: 'disabled',
  });
  await dialog
    .locator('.loose-summary')
    .evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-loose-summary.png`,
    animations: 'disabled',
  });

  await dialog
    .getByRole('button', { name: 'Guardar y publicar 2 piezas', exact: true })
    .click();
  await expect(page.locator('.request-feedback')).toBeHidden();
  await expect(page.getByRole('status')).toContainText('2 piezas publicadas.');
  await expect(
    page
      .getByRole('table', { name: 'Autos donantes', exact: true })
      .getByRole('row'),
  ).toHaveCount(donorsBefore);
  const { data } = await (
    await page.request.get('/api/auto/catalog?q=' + nonce)
  ).json();
  expect(data.items).toHaveLength(2);
  for (const part of data.items) {
    expect(part.donor).toBeNull();
    expect(part.vehicle).toMatchObject({
      make: 'Toyota',
      model: 'Yaris',
      year: 2018,
    });
    expect(part.stock).toBe(2);
    expect(part.details.vin).toBe('JH4KA8260MC000001');
  }
  expect(
    data.items.find((p: any) => p.name.startsWith('Alternador')).media,
  ).toHaveLength(1);
  expect(
    data.items.find((p: any) => p.name.startsWith('Radiador')).price,
  ).toBeNull();
});

test('seller sees loading for reads, writes, failures and deletion', async ({
  page,
}, info) => {
  let releaseRead!: () => void;
  const readGate = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  await page.route('**/api/auto/inventory', async (route) => {
    await readGate;
    await route.continue();
  });
  await login(page, 'mvp-vendor', '/mi-negocio');
  const loading = page.locator('.request-feedback');
  await expect(loading).toContainText('Cargando información');
  releaseRead();
  await expect(loading).toBeHidden();
  await page.unroute('**/api/auto/inventory');
  await page
    .getByRole('button', { name: 'Agregar pieza suelta', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Agregar repuestos',
    exact: true,
  });
  await expect(dialog.getByText('Plazo de desmontaje o entrega')).toHaveCount(
    0,
  );
  await dialog.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año del vehículo', { exact: true }).fill('2018');
  const name = 'Carga QA ' + info.project.name + Date.now();
  await dialog
    .getByRole('combobox', { name: 'Nombre de la pieza 1', exact: true })
    .fill(name);
  await dialog
    .getByLabel('Precio de la pieza 1', { exact: true })
    .fill('35000');
  const publish = dialog.getByRole('button', {
    name: 'Guardar y publicar 1 pieza',
    exact: true,
  });
  let releaseWrite!: () => void;
  const writeGate = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  await page.route('**/api/auto/inventory/parts', async (route) => {
    await writeGate;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: { message: 'Error de prueba de carga' },
      }),
    });
  });
  await publish.click();
  await expect(loading).toContainText('Guardando cambios');
  await expect(
    dialog.getByRole('button', { name: 'Guardando…', exact: true }).first(),
  ).toBeDisabled();
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-loading-save.png`,
  });
  releaseWrite();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(loading).toBeHidden();
  await page.unroute('**/api/auto/inventory/parts');
  await publish.click();
  await expect(dialog).toBeHidden();
  await expect(loading).toBeHidden();
  await page.getByLabel('Buscar en mi inventario').fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByRole('button', { name: 'Acciones para ' + name }).click();
  let releaseDelete!: () => void;
  const deleteGate = new Promise<void>((resolve) => {
    releaseDelete = resolve;
  });
  await page.route('**/api/auto/inventory/parts/*', async (route) => {
    await deleteGate;
    await route.continue();
  });
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: 'Eliminar pieza', exact: true })
    .click();
  await expect(loading).toContainText('Eliminando');
  releaseDelete();
  await expect(
    page.getByText('Pieza eliminada.', { exact: true }),
  ).toBeVisible();
  await expect(loading).toBeHidden();
  await expect(row).toHaveCount(0);
});
