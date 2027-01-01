import { test, expect } from '@playwright/test';

for (const mode of ['guest', 'account', 'both', 'card', 'navigation']) {
  const embedded = mode === 'card';
  const account = mode === 'account';
  test(
    mode === 'navigation' ? 'navigation after login recovers from a missing route bundle' :
    embedded
      ? 'integrated subscription with mock tokenization'
      : `hosted subscription with simulated ${mode} return and verified payer email`,
    async ({ page, baseURL }) => {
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
      const free = {
        id: 'gratis',
        name: 'Gratis',
        activeLimit: 50,
        monthlyClp: 0,
        available: true,
        activeCount: 0,
      };
      const plan = {
        id: 'crecimiento',
        name: 'Crecimiento',
        activeLimit: 250,
        monthlyClp: 1000,
        available: true,
        ...(embedded || mode === 'both'
          ? { publicKey: 'fixture', hosted: !embedded }
          : {}),
      };
      const requests: object[] = [];
      let subscription: object | null = null;
      let verified = false;
      let featured = false;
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
        if (url.href === 'https://sdk.mercadopago.com/js/v2')
          return route.fulfill({
            contentType: 'text/javascript',
            body: `
    window.MercadoPago=class {bricks(){return {create:async(type,id,{callbacks,initialization})=>{
      if(initialization.payer.email!=="fixture@example.test") throw Error("Unexpected payer");
      const button=document.createElement('button');button.textContent='Simular tokenización';
      button.onclick=()=>{callbacks.onSubmit({token:'fixture-generated-token',payer:{},unexpected:'ignored'});callbacks.onSubmit({token:'fixture-generated-token'})};
      document.getElementById(id).append(button);callbacks.onReady();return {unmount:()=>button.remove()}
    }}}}`,
          });
        if (
          url.href ===
          'https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=fixture'
        )
          return route.fulfill({
            contentType: 'text/html',
            body: '<h1>Proveedor simulado</h1>',
          });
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
        const ok = (data: unknown) =>
          route.fulfill({ json: { ok: true, data } });
        if (path === '/api/auto/config')
          return ok({
            sellerPlans: [
              { ...free, photoLimit: 1, statsDays: 7 },
              { ...plan, photoLimit: 5, statsDays: 30, featuredLimit: 5 },
              {
                ...plan,
                id: 'profesional',
                name: 'Profesional',
                monthlyClp: 19990,
                activeLimit: 1000,
              },
              {
                ...free,
                id: 'basica',
                name: 'Básica (prueba)',
                monthlyClp: 1100,
              },
            ],
            businessMonthlyClp: 79990,
            vehicles: [],
            makes: [],
            communes: [],
            suggestions: {},
            systems: [],
          });
        if (path === '/api/auto/account')
          return ok({
            status: 'activo',
            accepted: true,
            store: { id: 'store' },
            verified: true,
          });
        if (path === '/api/auto/stores') return ok([]);
        if (path === '/api/auto/inventory/statistics') {
          const totals = { views: 12, whatsapp: 4, calls: 2, appearances:40, positions:130, sponsored:8 };
          return ok({
            today: '2026-12-20',
            days: verified ? 30 : 7,
            totals,
            ...(verified
              ? {
                  daily: Array.from({ length: 30 }, (_, ago) => ({
                    ago,
                    ...totals,
                  })),
                  parts: [{ id: 'lamp', name: 'Foco local', ...totals }],
                }
              : {}),
          });
        }
        if (path.endsWith('/lamp/featured')) {
          featured = route.request().postDataJSON().enabled;
          return ok({ saved: true });
        }
        if (path === '/api/auto/inventory')
          return ok({
            store: {
              id: 'store',
              name: 'Desarmaduría de prueba', verified:mode==='both',
              type: 'desarmaduria',
              profile: {},
              private: {},
              status: 'activo',
              email,
            },
            sellerPlan: verified
              ? {
                  ...plan,
                  activeCount: 1,
                  photoLimit: 5,
                  featuredLimit: 5,
                  featuredCount: Number(featured),
                }
              : free,
            subscription,
            parts: [
              {
                id: 'lamp',
                name: 'Foco local',
                featured,
                media: [],
                stock: 1,
                availability: 'disponible',
                state: 'publicado',
                details: {},
              },
            ],
            catalog: [],
            donors: [],
          });
        if (path.endsWith('/billing/checkout')) {
          requests.push(route.request().postDataJSON());
          subscription = {
            status: embedded ? 'authorized' : 'pending',
            planId: plan.id,
            amount: 1000,
            payerEmail: email,
          };
          return ok({
            subscription,
            checkoutUrl: embedded
              ? null
              : 'https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=fixture',
          });
        }
        if (path.endsWith('/billing/refresh')) {
          if (account) {
            verified = true;
            subscription = {
              status: 'authorized',
              planId: plan.id,
              amount: 1000,
              paidUntil: new Date(Date.now() + 86400000).toISOString(),
              paymentState: 'approved',
            };
          }
          return ok({ subscription });
        }
        if (path.startsWith('/api/') || path.startsWith('/__/'))
          return route.abort();
        return route.continue();
      });
      await page.goto('/login?next=%2Fmi-negocio');
      await page.getByLabel('Correo electrónico', { exact: true }).fill(email);
      await page
        .getByLabel('Contraseña', { exact: true })
        .fill('local-fixture-only');
      await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
      if (mode === 'navigation') {
        await expect(page.locator('.inventory-search')).toBeVisible();
        const navigate = async (name: string) => {
          const menu = page.getByRole('button', {name:'Abrir menú',exact:true});
          if(await menu.isVisible()) await menu.click();
          await page.locator('header, [role="dialog"]').getByRole('link', {name,exact:true}).filter({visible:true}).first().click();
        };
        let missed = false;
        await page.route('**/chunk-*.js', async route => {
          if (missed) return route.fallback();
          missed = true;
          await route.fulfill({status:404, body:'Missing module'});
        });
        await navigate('Negocios');
        await expect(page.getByRole('heading', {name:'Estamos incorporando negocios'})).toBeVisible();
        expect(missed).toBe(true);
        await navigate('Mi negocio');
        await expect(page.locator('.inventory-search')).toBeVisible();
        return;
      }
      if (account) {
        await expect(page.locator('.inventory-search')).toBeVisible();
        let resumeSession!: () => void, resumeData!: () => void;
        const session = new Promise<void>(
          (resolve) => (resumeSession = resolve),
        );
        const data = new Promise<void>((resolve) => (resumeData = resolve));
        await page.route(
          '**/api/auto/account',
          async (route) => {
            await session;
            await route.fallback();
          },
          { times: 1 },
        );
        await page.route(
          '**/api/auto/inventory',
          async (route) => {
            await data;
            await route.fulfill({
              status: 503,
              json: { ok: false, error: { message: 'Intenta nuevamente' } },
            });
          },
          { times: 1 },
        );
        const waitingForSession = page.waitForRequest('**/api/auto/account');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitingForSession;
        const loading = page.locator('page-placeholder');
        await expect(loading).toBeVisible();
        await expect(page.locator('.site-footer')).not.toBeInViewport();
        await page.screenshot({
          path: 'tmp/opening-' + test.info().project.name + '.png',
        });
        const waitingForData = page.waitForRequest('**/api/auto/inventory');
        resumeSession();
        await waitingForData;
        await expect(loading).toBeVisible();
        await expect(page.locator('.site-footer')).not.toBeInViewport();
        await expect(page.locator('.request-feedback')).toHaveCount(0);
        resumeData();
        await page
          .getByRole('button', { name: 'Reintentar', exact: true })
          .click();
        await expect(page.locator('.inventory-search')).toBeVisible();
        await expect(loading).toHaveCount(0);
        await expect(page.locator('.site-footer')).toBeVisible();
      }
      await page
        .getByRole('link', { name: 'Suscripción', exact: true })
        .click({ timeout: 10000 });
      await expect(page.locator('.business-access')).toContainText(
        '$79.990 CLP al mes',
      );
      const capture = async (name: string) =>
        page.screenshot({
          path: 'tmp/' + name + '-' + test.info().project.name + '.png',
        });
      if (account) await capture('subscriptions');
      if (account && test.info().project.name==='desktop') {
        const rail=page.locator('.plan-options');
        const card=await rail.locator('article').first().boundingBox();
        const start=card!.x+card!.width-8, y=card!.y+50;
        await page.mouse.move(start,y);
        await page.mouse.down();
        await page.mouse.move(start-210,y,{steps:10});
        await page.mouse.up();
        await expect.poll(()=>rail.evaluate(node=>node.scrollLeft)).toBeGreaterThan(100);
      }
      await page.locator('.business-access summary').click();
      await expect(
        page.getByRole('link', { name: 'Consultar por Business' }),
      ).toHaveAttribute('href', '/contacto');
      await page.locator('.business-access summary').click();
      const openPlan = () =>
        page
          .locator('.plan-options summary')
          .filter({ hasText: 'Crecimiento' })
          .click();
      await openPlan();
      await page.locator('article.seller-plan-card').filter({hasText: 'Crecimiento'}).getByRole('button', { name: 'Contratar plan' }).click();
      const consent = page.getByRole('checkbox', { name: /Acepto el cobro/ });
      await expect(page.getByLabel('Correo del pagador')).toHaveCount(0);
      await expect(consent).toBeEnabled();
      if (account) await capture('checkout');
      const early = page.getByRole('checkbox', {name:/Elijo contratar antes/});
      await consent.check();
      if(mode==='both') await expect(early).toHaveCount(0);
      else {
        await expect(early).not.toBeChecked();
        await expect(page.getByRole('link',{name:'Verificar primero sin pagar'})).toHaveAttribute('href',/tab=profile/);
        if (!embedded) await expect(page.getByRole('button',{name:'Continuar al pago'})).toBeDisabled();
        else await expect(page.locator('subscription-card')).toHaveCount(0);
        await early.check();
      }
      if (embedded) {
        await page.getByRole('button', { name: 'Volver', exact: true }).click();
        await openPlan();
        await page.locator('article.seller-plan-card').filter({hasText: 'Crecimiento'}).getByRole('button', { name: 'Contratar plan' }).click();
        await expect(early).not.toBeChecked();
        await early.check();
        await expect(consent).not.toBeChecked();
        await consent.check();
      }
      if (!embedded) {
        await expect(page.locator('subscription-card')).toHaveCount(0);
        await expect(
          page.getByText(/sin cuenta y usar una tarjeta/),
        ).toBeVisible();
        await expect(
          page.locator('script[src*="sdk.mercadopago.com"]'),
        ).toHaveCount(0);
      }
      expect(requests).toHaveLength(0);
      await page
        .getByRole('button', {
          name: embedded ? 'Simular tokenización' : 'Continuar al pago',
        })
        .click();
      if (!embedded) {
        await expect(
          page.getByRole('heading', { name: 'Proveedor simulado' }),
        ).toBeVisible();
        await page.goto('/mi-negocio?billing=return');
      }
      await expect(page.locator('.seller-plan-usage')).toContainText(
        embedded || account
          ? 'autorizada por Mercado Pago'
          : 'pendiente de pago',
      );
      await expect(page.locator('.seller-plan-usage')).toContainText(
        account ? 'Plan Crecimiento' : 'Plan Gratis',
      );
      expect(requests).toEqual([
        {
          planId: 'crecimiento',
          monthlyClp: 1000,
          recurringConsent: true, termsVersion:'2027-01-01.1',
          ...(mode==='both'?{}:{beforeVerification:true}),
          ...(embedded ? { token: 'fixture-generated-token' } : {}),
        },
      ]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await page
        .getByRole('link', { name: 'Estadísticas', exact: true })
        .click();
      const stats = page.locator('seller-statistics');
      await expect(stats).toContainText(
        account ? 'Últimos 30 días' : 'Últimos 7 días',
      );
      await expect(stats).not.toContainText(/llama/i);
      await expect(stats.locator('.totals > div')).toHaveCount(5);
      await expect(stats.locator('.totals strong')).toHaveText(['12','4','40','3,3','8']);
      await expect(stats.locator('.bars button')).toHaveCount(account ? 7 : 0);
      await expect(stats.locator('tbody tr')).toHaveCount(account ? 1 : 0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      if (account) {
        await stats.screenshot({
          style: '.site-header {visibility:hidden}',
          path: 'tmp/stats-' + test.info().project.name + '.png',
        });
        if (test.info().project.name === 'mobile') {
          await page.setViewportSize({ width: 320, height: 700 });
          expect(
            await stats.evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true);
          await page.setViewportSize({ width: 390, height: 844 });
        }
        await stats.getByRole('button', { name: 'Días anteriores' }).click();
        await expect(stats.locator('.reading')).toContainText('13/12');
        await stats.locator('.bars button').first().click();
        await expect(stats.locator('.reading')).toContainText('7/12');
        await page.route('**/api/auto/inventory/statistics', (route) =>
          route.fulfill({
            json: {
              ok: true,
              data: {
                today: '2026-12-20',
                days: 30,
                totals: { views: 0, calls: 3, whatsapp: 0 },
                daily: [],
                parts: [],
              },
            },
          }),
        );
        await stats
          .getByRole('button', { name: 'Actualizar estadísticas' })
          .click();
        await expect(stats.locator('.empty')).toBeVisible();
        await expect(stats.locator('.bars')).toHaveCount(0);
        await stats.screenshot({
          style: '.site-header {visibility:hidden}',
          path: 'tmp/empty-' + test.info().project.name + '.png',
        });
      }
      if (account) {
        for (const [name, selector] of [
          ['Mi catálogo', '#own-catalog-title'],
          ['Mi negocio', '#business-profile-title'],
          ['Suscripción', '.usage'],
          ['Inventario', '.inventory-search'],
        ]) {
          await page
            .locator('.merchant .tabs')
            .getByRole('link', { name, exact: true })
            .click();
          await expect(page.locator(selector)).toBeVisible();
          await capture('panel-' + name);
          if (name === 'Mi negocio') {
            await page
              .getByRole('button', { name: 'Editar perfil', exact: true })
              .click();
            await expect(
              page.getByRole('heading', { name: 'Editar perfil del negocio' }),
            ).toBeVisible();
            await capture('profile-form');
            await page
              .getByRole('button', { name: 'Cancelar', exact: true })
              .click();
          }
          for (const width of [320, 360, 390, 768, 1024, 1360]) {
            await page.setViewportSize({ width, height: 820 });
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            ).toBe(true);
          }
          await page.setViewportSize(test.info().project.use.viewport!);
        }
        for (const title of ['Agregar auto donante', 'Agregar pieza suelta']) {
          await page.getByRole('button', { name: title, exact: true }).click();
          const dialog = page.getByRole('dialog');
          await expect(dialog).toBeVisible();
          await capture(title);
          expect(
            await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          ).toBe(true);
          const acceptClose = (d: import('@playwright/test').Dialog) =>
            d.accept();
          page.once('dialog', acceptClose);
          await dialog
            .getByRole('button', { name: 'Cerrar', exact: true })
            .click();
          await expect(dialog).toBeHidden();
          page.off('dialog', acceptClose);
        }
      }
      await page.getByRole('link', { name: 'Inventario', exact: true }).click();
      await page
        .getByRole('button', { name: 'Acciones para Foco local' })
        .click();
      const highlight = page.getByRole('button', { name: 'Destacar pieza' });
      if (account) {
        await highlight.click();
        await expect(page.getByText('1 de 5 destacados')).toBeVisible();
      } else await expect(highlight).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  );
}

test('terms and privacy are accessible and support requires permission', async ({page,baseURL})=>{
  const origin=new URL(baseURL!).origin;
  expect(['127.0.0.1','localhost']).toContain(new URL(origin).hostname);
  await page.addInitScript(()=>localStorage.setItem('trovio.analytics','no'));
  let sent=0;
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin) return route.abort();
    if(url.pathname==='/api/auto/support'){
      expect(route.request().postDataJSON().consentVersion).toBe('2027-01-01.1');
      expect(route.request().postDataJSON().topic).toBe('Privacidad y datos personales');
      sent++;
      return route.fulfill({json:{ok:true,data:{reference:'SOPORTE1'}}});
    }
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,data:{}}});
    return route.continue();
  });
  await page.goto('/terminos-condiciones');
  await expect(page.getByRole('heading',{name:'Marcha blanca gratuita'})).toBeVisible();
  await expect(page.getByText(/El catálogo de repuestos automotrices es público/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Imprimir o guardar como PDF'})).toBeVisible();
  await page.getByRole('link',{name:'Solicitar ayuda o presentar un reclamo'}).click();
  await page.getByLabel('Motivo de la consulta').selectOption('Privacidad y datos personales');
  await page.getByLabel('Tu nombre').fill('Prueba local');
  await page.getByLabel('Correo para responderte').fill('local@example.test');
  await page.getByLabel(/En qué te ayudamos/).fill('Quiero solicitar mis datos');
  const send=page.getByRole('button',{name:'Enviar a soporte'});
  const consent = page.getByRole('checkbox',{name:/Autorizo el uso/});
  await expect(consent).not.toBeChecked();
  await send.click();
  await expect(consent).toBeFocused();
  expect(await consent.evaluate(input => (input as HTMLInputElement).validity.valueMissing)).toBe(true);
  expect(sent).toBe(0);
  await consent.check();
  await send.click();
  await expect(page.getByText(/Referencia SOPORTE1/)).toBeVisible();
  expect(sent).toBe(1);
  await page.goto('/privacidad');
  await expect(page.getByText(/portabilidad/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
