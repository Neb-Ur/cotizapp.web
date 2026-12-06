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
async function responseFrom(page: Page, path: string) {
  const response = await page.waitForResponse(
    (r) =>
      r.url().includes('/api/auto') &&
      r.url().includes(path) &&
      r.request().method() === 'POST',
  );
  const data = await response.json();
  expect(response.status(), JSON.stringify(data)).toBe(200);
  return data.data;
}

test('anonymous discovery and manual list survive reload without requiring account', async ({
  page,
}, info) => {
  await open(page, '/buscar?q=no-existe-esta-pieza-qa');
  await expect(
    page.getByText('Todavía no encontramos esa pieza'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Cotizar lo que necesito' }).click();
  await page.getByLabel('Marca', { exact: true }).fill('Toyota');
  await page.getByLabel('Modelo', { exact: true }).fill('Yaris');
  await page
    .getByLabel('Nombre de la pieza', { exact: true })
    .fill('Foco izquierdo');
  await page.getByLabel('Cantidad', { exact: true }).fill('2');
  await page.reload();
  await expect(
    page.getByLabel('Nombre de la pieza', { exact: true }),
  ).toHaveValue('Foco izquierdo');
  await expect(page.getByLabel('Cantidad', { exact: true })).toHaveValue('2');
  await expect(
    page.getByRole('link', { name: 'Ingresar y continuar' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Enviar solicitud a los negocios' }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-list.png`,
    fullPage: true,
  });
});

test('seller creates a donor, batch with incomplete draft, standalone piece, real image and sold status', async ({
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
    .getByRole('button', { name: '+ Agregar auto', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Marca', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año', { exact: true }).fill('2014');
  await dialog
    .getByLabel('Código interno', { exact: true })
    .fill('QA-' + info.project.name + '-' + Date.now());
  await dialog
    .getByRole('combobox', { name: 'Publicación', exact: true })
    .selectOption('publicado');
  await dialog
    .getByRole('button', { name: 'Guardar auto', exact: true })
    .click();
  await expect(
    dialog.getByText('Auto guardado. Puedes continuar cargando sus piezas.'),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: 'Continuar y cargar sus piezas' })
    .click();
  const batch = page.getByRole('dialog');
  await batch
    .getByRole('button', { name: '+ Alternador', exact: true })
    .click();
  await batch
    .getByRole('button', { name: '+ Otra pieza', exact: true })
    .click();
  await batch.getByRole('button', { name: 'Guardar 2 piezas' }).click();
  await expect(
    page.getByText('1 piezas publicadas y 1 borradores guardados.'),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '+ Agregar pieza suelta', exact: true })
    .click();
  const part = page.getByRole('dialog');
  const name = 'Radiador QA ' + info.project.name + ' ' + Date.now();
  await part.getByLabel('Nombre de la pieza', { exact: true }).fill(name);
  await part
    .getByRole('combobox', { name: 'Condición', exact: true })
    .selectOption('buen_estado');
  await part.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await part.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await part.getByLabel('Año del vehículo', { exact: true }).fill('2014');
  await part.getByLabel('Precio final por unidad en CLP').fill('45000');
  await part
    .getByRole('combobox', { name: 'Disponibilidad', exact: true })
    .selectOption('disponible');
  await part
    .getByRole('combobox', { name: 'Estado de publicación', exact: true })
    .selectOption('publicado');

  await part
    .getByRole('button', { name: 'Guardar pieza', exact: true })
    .click();
  await expect(
    part.getByText('Pieza guardada.', { exact: true }),
  ).toBeVisible();
  const png = await sharp({
    create: { width: 120, height: 90, channels: 3, background: '#46bd98' },
  })
    .png()
    .toBuffer();
  await part
    .locator('input[type=file]')
    .setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await expect(part.getByText('Foto guardada.', { exact: true })).toBeVisible();
  await expect(part.locator('.photos img')).toHaveCount(1);
  page.once('dialog', (dialog) => dialog.accept());
  await part.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByLabel('Buscar en mi inventario').fill(name);
  const row = page.locator('.inventory-row').filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'Marcar vendida' }).click();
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
});

test('one buyer request reaches two sellers and presents partial versus complete coverage', async ({
  browser,
  page,
}, info) => {
  await login(page, 'mvp-buyer', '/mi-lista');
  await page.getByLabel('Marca', { exact: true }).fill('Toyota');
  await page.getByLabel('Modelo', { exact: true }).fill('Yaris');
  await page.getByLabel('Año Opcional').fill('2014');
  await page.getByRole('button', { name: '+ Agregar otra pieza' }).click();
  await page
    .getByLabel('Nombre de la pieza', { exact: true })
    .fill('Foco izquierdo ' + info.project.name);
  await page.getByRole('button', { name: '+ Agregar otra pieza' }).click();
  await page
    .getByLabel('Nombre de la pieza', { exact: true })
    .nth(1)
    .fill('Radiador');
  await page.getByText('Desarmaduría de validación', { exact: true }).click();
  await page.getByText('Repuestos de validación', { exact: true }).click();
  await page.getByLabel('Tu nombre o alias').fill('Comprador de validación');
  const sent = responseFrom(page, '/quotes');
  await page
    .getByRole('button', {
      name: 'Enviar solicitud a los negocios',
      exact: true,
    })
    .click();
  const result = await sent;
  await expect(page).toHaveURL(new RegExp(result.id));
  await expect(page.getByText('Esperando respuesta')).toHaveCount(2);
  for (const [who, full] of [
    ['mvp-vendor', false],
    ['mvp-other', true],
  ] as const) {
    const context = await browser.newContext({
      viewport: info.project.use.viewport,
    });
    const vendor = await context.newPage();
    await login(vendor, who, '/mi-negocio?tab=inbox');
    const link = vendor.locator('.request-row').first();
    await link.click();
    await expect(
      vendor.getByRole('heading', { name: 'Responde la consulta por piezas' }),
    ).toBeVisible();
    const responses = vendor.getByRole('combobox', {
      name: 'Tu respuesta',
      exact: true,
    });
    for (let i = 0; i < 2; i++) {
      await responses
        .nth(i)
        .selectOption(i === 0 || full ? 'disponible' : 'no_disponible');
    }
    const qty = vendor.getByLabel('Cantidad ofrecida', { exact: true });
    for (let i = 0; i < (full ? 2 : 1); i++) {
      await qty.nth(i).fill('1');
      await vendor
        .getByLabel('Precio final por unidad en CLP', { exact: true })
        .nth(i)
        .fill(String(20000 + i * 10000));
      await vendor
        .getByRole('combobox', { name: 'Aplicación a este auto', exact: true })
        .nth(i)
        .selectOption('confirmada');
      await vendor
        .getByLabel('Plazo de entrega o desmontaje', { exact: true })
        .nth(i)
        .fill('Lista para retirar hoy');
    }
    const received = responseFrom(vendor, '/response');
    await vendor
      .getByRole('button', { name: 'Enviar respuesta', exact: true })
      .click();
    await received;
    await expect(
      vendor.getByText(
        'Respuesta enviada. El comprador puede verla en su bandeja.',
      ),
    ).toBeVisible();
    await context.close();
  }
  await page
    .getByRole('button', { name: 'Actualizar respuestas', exact: true })
    .click();
  await expect(page.getByText('1 de 2 piezas confirmadas')).toBeVisible();
  await expect(page.getByText('2 de 2 piezas confirmadas')).toBeVisible();
  await expect(
    page.getByText('Total por todas las piezas', { exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText('Total por las piezas confirmadas', { exact: true }),
  ).toHaveCount(1);
  await page.screenshot({
    path: `tmp/automotive/screenshots/${info.project.name}-comparison.png`,
    fullPage: true,
  });
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: 'Encontré las piezas', exact: true })
    .click();
  await expect(
    page.locator('.pill').filter({ hasText: 'Cerrada' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Respuestas a tu cotización' }),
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
  await page
    .getByRole('combobox', { name: 'Tipo de negocio', exact: true })
    .selectOption('repuestera');
  await page
    .getByLabel('Dirección del negocio', { exact: true })
    .fill('Dirección de fixture 123');
  await page
    .getByRole('combobox', { name: 'Comuna', exact: true })
    .selectOption('Santiago');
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
    .getByRole('button', { name: '+ Agregar pieza suelta', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Nombre de la pieza', { exact: true })
    .fill('Pieza registro directo ' + nonce);
  await dialog.getByLabel('Marca del vehículo', { exact: true }).fill('Toyota');
  await dialog.getByLabel('Modelo del vehículo', { exact: true }).fill('Yaris');
  await dialog.getByLabel('Año del vehículo', { exact: true }).fill('2014');
  await dialog
    .getByRole('combobox', { name: 'Estado de publicación', exact: true })
    .selectOption('publicado');
  await dialog
    .getByRole('button', { name: 'Guardar pieza', exact: true })
    .click();
  await expect(
    dialog.getByText('Pieza guardada.', { exact: true }),
  ).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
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
