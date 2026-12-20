import { test, expect } from '@playwright/test';

for (const mode of ['guest', 'account', 'card']) {
  const embedded = mode === 'card';
  const account = mode === 'account';
  test(
    embedded
      ? 'integrated subscription with mock tokenization'
      : `hosted subscription with simulated ${mode} return and verified payer email`,
    async ({ page, baseURL }) => {
      const origin = new URL(baseURL!).origin;
      expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.name));
      const email = 'fixture@example.test';
      const payer = account ? email : 'payer@example.test';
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
        ...(embedded ? { publicKey: 'fixture', hosted: true } : {}),
      };
      const requests: object[] = [];
      let subscription: object | null = null;
      let verified = false;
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
    window.MercadoPago=class {bricks(){return {create:async(type,id,{callbacks})=>{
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
            sellerPlans: [free, plan],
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
        if (path === '/api/auto/inventory')
          return ok({
            store: {
              id: 'store',
              name: 'Negocio local',
              profile: {},
              private: {},
              status: 'activo',
              email,
            },
            sellerPlan: verified ? { ...plan, activeCount: 0 } : free,
            subscription,
            parts: [],
            catalog: [],
            donors: [],
          });
        if (path.endsWith('/billing/checkout')) {
          requests.push(route.request().postDataJSON());
          subscription = {
            status: embedded ? 'authorized' : 'pending',
            planId: plan.id,
            amount: 1000,
            payerEmail: payer,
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
      await page
        .getByRole('link', { name: 'Suscripción', exact: true })
        .click({ timeout: 10000 });
      await page.getByRole('button', { name: 'Contratar plan' }).click();
      const consent = page.getByRole('checkbox', { name: /Acepto el cobro/ });
      await expect(consent).toBeDisabled();
      await page.getByLabel('Correo del pagador').fill(payer);
      await expect(
        page.getByText(/Si usas una cuenta de Mercado Pago/),
      ).toBeVisible();
      await consent.check();
      if (embedded) {
        await page.getByRole('button', { name: 'Volver', exact: true }).click();
        await page.getByRole('button', { name: 'Contratar plan' }).click();
        await expect(consent).not.toBeChecked();
        await page.getByLabel('Correo del pagador').fill(payer);
        await consent.check();
      }
      expect(requests).toHaveLength(0);
      await page
        .getByRole('button', {
          name: embedded ? 'Simular tokenización' : 'Abrir Mercado Pago para pagar',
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
          recurringConsent: true,
          payerEmail: payer,
          ...(embedded ? { token: 'fixture-generated-token' } : {}),
        },
      ]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );
}
