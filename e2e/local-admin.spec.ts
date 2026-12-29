import {readFileSync} from 'node:fs';
import { test, expect } from '@playwright/test';

test('admin dashboard filters and moderates businesses', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  const email = 'fixture@example.test';
  const id = 'local-billing';
  const user = {
    localId: id,
    email,
    emailVerified: true,
    providerUserInfo: [{ providerId: 'password', email }],
  };
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const jwt =
    encode({ alg: 'none' }) +
    '.' +
    encode({
      user_id: id,
      sub: id,
      iat: now,
      exp: now + 3600,
      auth_time: now,
      email,
      email_verified: true,
      firebase: { sign_in_provider: 'password' },
    }) +
    '.';
  let state = 'activo';
  const product=JSON.parse(readFileSync('e2e/fixtures/store-contact.json','utf8')).data;
  let received:any;
  let resolved=false;
  let ticketState='recibido';
  await page.addInitScript(() => {
    localStorage.setItem('trovio.analytics', 'no');
    Object.assign(window, {
      __FIREBASE_CONFIG__: {
        apiKey: 'local-only',
        projectId: 'demo-test',
        authDomain: 'localhost',
      },
      __FIREBASE_AUTH_EMULATOR_URL__: location.origin,
    });
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (path.endsWith('accounts:signInWithPassword'))
      return route.fulfill({
        json: {
          ...user,
          idToken: jwt,
          refreshToken: 'local-only',
          expiresIn: '3600',
        },
      });
    if (path.endsWith('accounts:lookup'))
      return route.fulfill({ json: { users: [user] } });
    const ok = (data: unknown) => route.fulfill({ json: { ok: true, data } });

    if (path === '/api/auto/config')
      return ok({
        sellerPlans: [],
        vehicles: [],
        makes: [],
        communes: [],
        suggestions: {},
        systems: [],
      });
    if (path === '/api/auto/account')
      return ok({
        admin: true,
        verified: true,
        accepted: true,
        status: 'activo',
      });
    if(path==='/api/auto/admin/ratings')return ok({items:url.searchParams.get('history')==='1'?[]:[
      {id:'fixture-1',state:'pendiente',business_name:'Repuestos del Sur',author_name:'Daniela R.',stars:4,experience:'Compra',body:'Me ayudaron a encontrar la pieza que necesitaba.',created_at:'2026-12-01'}
    ]});
    if(path==='/api/auto/ratings')return ok({items:[],total:0});
    if(path==='/api/auto/events')return ok({});
    if(path==='/api/auto/parts/'+product.id)return ok(product);
    if(path==='/api/auto/reports'){
      received=route.request().postDataJSON();
      return ok({received:true});
    }
    if(path==='/api/auto/admin/reports/r/evidence')return ok([received.photos[0].split(',')[1]]);
    if(path==='/api/auto/admin/reports/r'){resolved=true;return ok({saved:true});}
    if (path === '/api/auto/admin/stores/a') {
      state = route.request().postDataJSON().state;
      return ok({ saved: true });
    }
    if (path === '/api/auto/admin/verifications') return ok({ items: [] });
    if (path === '/api/auto/admin/traffic')
      return ok({
        totals: ['day', 'week', 'month'].map((kind, i) => ({
          kind,
          views: 42 * (i + 1),
          visitors: 21 * (i + 1),
        })),
        series: Array.from({ length: 30 }, (_, i) => ({
          day: '2026-11-' + String(i + 1).padStart(2, '0'),
          views: i + 13,
          visitors: Math.max(i - 8, 0),
        })),
        pages: [
          { page: 'inicio', views: 44 },
          { page: 'piezas', views: 33 },
        ],
        parts: [{ name: 'Foco izquierdo', store: 'Local A', views: 17 }],
      });
    if (path === '/api/auto/admin/support/abcd1234') {
      expect(route.request().method()).toBe('PATCH');
      ticketState=route.request().postDataJSON().state;
      return ok({saved:true});
    }
    if (path === '/api/auto/admin/support'){
      const filter=new URL(route.request().url()).searchParams;
      const match=filter.get('state')===ticketState && (!filter.get('q')||filter.get('q')==='ABCD1234');
      return ok({pending:ticketState==='recibido'?1:0,more:false,items:match?[{
        id:'abcd1234',state:ticketState,created_at:new Date().toISOString(),
        data:{topic:'Cuenta y acceso',message:'Necesito recuperar mi cuenta.',name:'Prueba local',email:'prueba@example.test'}
      }]:[]});
    }
    if (path === '/api/auto/admin')
      return ok({
        asOf: new Date().toISOString(),
        reports: received?[{id:'r',state:resolved?'resuelto':'recibido',store_status:state,data:{kind:'fraud',title:product.name,storeName:'Local A',storeId:'a',photoCount:1,message:received.message}}]:[],
        support:{pending:1},
        series: Array.from({ length: 12 }, (_, i) => ({
          key: String(i),
          label:
            [
              'ene',
              'feb',
              'mar',
              'abr',
              'may',
              'jun',
              'jul',
              'ago',
              'sept',
              'oct',
              'nov',
              'dic',
            ][i] + ' 2026',
          amount: [0, 0, 0, 0, 0, 0, 1000, 2200, 1000, 3300, 2100, 1100][i],
          count: [0, 0, 0, 0, 0, 0, 1, 2, 1, 3, 2, 1][i],
        })),
        stores: [
          {
            id: 'a',
            auto_profile: {},
            auto_private: {},
            auto_status: state,
            region: 'Metropolitana',
            commune: 'Puente Alto',
            verificationStatus:
              state === 'suspendido' ? 'suspendido' : 'verificado',
            lastReview: {
              code: 'TRV-123456',
              method: 'video',
              status: 'verificado',
            },
            auto_verified_at: '2026-01-01',
            business_name: 'Local A',
            business_type: 'desarmaduria',
            billing: {
              plan: 'Profesional',
              amount: 1100,
              collected: 1100,
              soon: true,
            },
          },
        ],
      });
    return route.continue();
  });
  await page.goto('/login?next=%2Fadmin');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(email);
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill('local-fixture-only');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();

  await expect(page.locator('.summary')).toContainText('$1.100 CLP');
  await expect(page.locator('.scale')).toContainText('$3.300 CLP');
  await page.getByRole('button', { name: /Períodos vencidos/ }).click();
  await expect(page.getByRole('table')).toContainText('No hay negocios');
  await page.getByRole('button', { name: 'Resumen', exact: true }).click();
  await page.getByRole('button', { name: /Vencen en 7 días/ }).click();
  await expect(page.getByRole('table')).toContainText('Local A');
  await page.getByRole('button', { name: 'Resumen', exact: true }).click();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.locator('.column')).toHaveCount(6);
  await page.getByLabel('Período del gráfico').selectOption('12');
  await page.getByRole('button', { name: 'Cantidad' }).click();
  await page.locator('.column').nth(9).click();
  await expect(page.locator('.reading')).toContainText('3 cobros');
  await page.getByRole('button', { name: 'Monto' }).click();
  await expect(page.locator('.reading')).toContainText('$3.300 CLP');
  await page.getByRole('button',{name:/^Reseñas/}).click();
  await expect(page.locator('.reviewer')).toContainText('Daniela R.');
  await expect(page.getByText('Solo evidencia privada')).toHaveCount(0);
  await page.screenshot({path:'tmp/review-'+test.info().project.name+'.png',fullPage:true});
  await page.getByRole('button',{name:'Historial',exact:true}).click();
  await expect(page.getByText('No hay casos en esta bandeja.')).toBeVisible();
  await page.getByRole('button', { name: /^Negocios / }).click();
  await expect(page.locator('.summary')).toHaveCount(0);
  await page.getByLabel('Buscar negocio').fill('trv123456');
  const filterToggle = page.locator('.filter-toggle');
  if (await filterToggle.isVisible()) await filterToggle.click();
  await page.getByLabel('Región').selectOption('Metropolitana');
  await page
    .getByRole('combobox', { name: 'Cuenta' })
    .selectOption('suspendido');
  await expect(page.getByRole('table')).toContainText('No hay negocios');
  await page.getByRole('combobox', { name: 'Cuenta' }).selectOption('activo');
  await expect(page.getByRole('table')).toContainText('TRV-123456');
  await page.getByRole('button', { name: 'Ver solicitud TRV-123456' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('TRV-123456');
  await page.getByRole('button',{name:'Soporte (1)'}).click();
  await expect(page.getByText('Necesito recuperar mi cuenta.')).toBeVisible();
  await expect(page.getByRole('link',{name:'Responder por correo'})).toHaveAttribute('href',/^mailto:prueba@example.test.*ABCD1234$/);
  await page.getByLabel('Buscar mensajes').fill('ABCD1234');
  await page.getByLabel('Buscar mensajes').press('Enter');
  await page.getByRole('button',{name:'Marcar resuelto'}).click();
  await expect(page.getByRole('button',{name:'Soporte (0)'})).toBeVisible();
  await page.getByRole('combobox',{name:'Estado'}).selectOption('resuelto');
  await page.getByRole('button',{name:'Reabrir'}).click();
  await expect(page.getByRole('button',{name:'Soporte (1)'})).toBeVisible();
  await page.getByRole('button', { name: 'Reportes' }).click();
  await expect(page.getByText('Sin reportes pendientes.')).toBeVisible();
  await page.getByRole('button', { name: /^Negocios / }).click();
  await expect(page.getByLabel('Buscar negocio')).toHaveValue('trv123456');
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  if(await filterToggle.isVisible()) await filterToggle.click();
  await page.getByRole('button', {name:/^Acciones de /}).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', {name:/^Acciones de /}).first().click();
  await page.getByRole('button', { name: 'Detalles' }).click();
  page.on('dialog', (d) => d.accept('Prueba local'));
  await page.getByRole('button', { name: 'Deshabilitar negocio' }).click();
  await expect(page.getByRole('table')).toContainText('Bloqueada');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: 'tmp/directory-' + test.info().project.name + '.png',
    fullPage: true,
  });
  await page.getByRole('button', {name:/^Acciones de /}).first().click();
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Desbloqueada');
  await page.getByRole('button', {name:/^Acciones de /}).first().click();
  await page.getByRole('button', { name: 'Detalles' }).click();
  await expect(
    page.getByRole('button', { name: 'Deshabilitar negocio' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Visitas', exact: true }).click();
  await expect(page.locator('.visit-totals')).toContainText('21 IP únicas');
  await expect(page.locator('.rankings')).toContainText('Foco izquierdo');
  await expect(page.locator('.column')).toHaveCount(7);
  await page.getByRole('button', { name: 'IP únicas', exact: true }).click();
  await page.getByLabel('Período de visitas').selectOption('30');
  await expect(page.locator('.column')).toHaveCount(30);
  await page.locator('.column').nth(18).click();
  await expect(page.locator('.reading')).toContainText('10 IP únicas');
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await expect(page.locator('.rankings')).toContainText('Fichas de repuestos');
  await page.screenshot({
    path: 'tmp/traffic-' + test.info().project.name + '.png',
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.goto('/piezas/'+product.id+'/detalle');
  await page.getByRole('button',{name:/Denunciar publicación/}).click();
  const dialog=page.getByRole('dialog',{name:'Denunciar posible estafa'});
  await dialog.getByRole('textbox').fill('Me pidieron un anticipo sospechoso');
  await dialog.getByRole('checkbox').check();
  const file={name:'captura.png',mimeType:'image/png',buffer:await page.screenshot()};
  await dialog.locator('input[type=file]').setInputFiles([file,file,file,file]);
  await dialog.getByText('Enviar denuncia').click();
  await expect(dialog.getByRole('alert')).toContainText('hasta tres');
  await dialog.locator('input[type=file]').setInputFiles(file);
  await dialog.getByText('Enviar denuncia').click();
  await expect(page.getByText(/Denuncia recibida/)).toBeVisible();
  expect(received.targetId).toEqual(product.id);
  expect(received.photos[0]).toMatch(/^data:image\/jpeg/);
  await page.goto('/admin');
  await page.getByRole('button',{name:'Reportes (1)'}).click();
  await page.getByRole('button',{name:'Ver fotos (1)'}).click();
  await expect(page.getByAltText('Evidencia 1')).toBeVisible();
  await page.getByText('Cerrar fotos').click();
  await page.getByRole('button',{name:'Suspender negocio'}).click();
  await expect(page.getByText(/· suspendido/)).toBeVisible();
  await page.getByRole('button',{name:'Marcar resuelto'}).click();
  await expect(page.getByText('resuelto',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('Consented browser', () => {
  // The default HeadlessChrome agent is deliberately excluded from visit counts.
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
  });
  test('public visits require fresh permission and exclude search parameters', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
    const visits: unknown[] = [];
    await page.addInitScript(() => {
      if (!localStorage.getItem('trovio.analytics'))
        localStorage.setItem('trovio.analytics', 'yes');
    });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/auto/traffic') {
        visits.push(route.request().postDataJSON());
        return route.fulfill({ json: { ok: true, data: { recorded: true } } });
      }
      if (url.pathname.startsWith('/api/'))
        return route.fulfill({ json: { ok: true, data: {} } });
      return route.continue();
    });
    await page.goto('/ayuda?q=privado');
    await expect(page.locator('.consent-banner')).toBeVisible();
    expect(visits).toEqual([]);
    await page
      .getByRole('button', { name: 'Permitir analítica', exact: true })
      .click();
    await expect.poll(() => visits.length).toBe(1);
    await page.goto('/privacidad?correo=privado');
    await expect.poll(() => visits.length).toBe(2);
    expect(visits).toEqual([
      { page: 'ayuda', consent: 'visits-v1' },
      { page: 'privacidad', consent: 'visits-v1' },
    ]);
    await page
      .getByRole('button', { name: 'Preferencias de analítica', exact: true })
      .click();
    await page.getByRole('button', { name: 'Solo lo necesario' }).click();
    await page.goto('/ayuda');
    await expect(page.locator('h1')).toBeVisible();
    expect(visits).toHaveLength(2);
  });
});
