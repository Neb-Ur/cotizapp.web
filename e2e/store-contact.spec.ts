import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Public fixture photos; contact information is injected locally and never written to production.
const fixture = JSON.parse(
  readFileSync('e2e/fixtures/store-contact.json', 'utf8'),
);
for (const photo of fixture.data.media) {
  photo.url = photo.thumbnail_url = '/assets/demo-pieces/carroceria.svg';
}
test.beforeEach(async ({ page,baseURL }) => {
  // Isolate the local fixtures from the private production API behind the dev proxy.
  if(['localhost','127.0.0.1'].includes(new URL(baseURL!).hostname)){
    await page.route('**/api/auto/config',r=>r.fulfill({json:{ok:true,data:{sellerPlans:[],makes:[],vehicles:[],communes:[],systems:[],suggestions:{}}}}));
    await page.route('**/api/auto/ratings?*',r=>r.fulfill({json:{ok:true,data:{items:[],total:0}}}));
    await page.route('**/api/auto/events',r=>r.fulfill({json:{ok:true,data:{}}}));
  }
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
});
test('product gallery, contact links and Maps work without mobile overflow', async ({
  page,
}, info) => {
  await page.route('**/api/auto/parts/' + fixture.data.id, (r) =>
    r.fulfill({ json: fixture }),
  );
  await page.goto('/piezas/' + fixture.data.id + '/detalle');
  await expect(page.locator('.store-contact-heading h2')).toHaveText(
    fixture.data.store.name,
  );
  const card = page.locator('.store-contact-card');
  await expect(card.locator('a[href^="tel:"]')).toHaveAttribute(
    'href',
    'tel:+56912345678',
  );
  await expect(card.locator('button.store-whatsapp')).toBeVisible();
  await expect(card.getByText('Sin verificar')).toBeVisible();
  await expect(
    card.getByRole('link', { name: 'Ver ubicación' }),
  ).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=-33.51%2C-70.75',
  );
  await page.getByRole('button', { name: 'Ver foto 2', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Ver foto 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Ampliar foto del producto' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver foto 1', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page
    .locator('.product-main-photo > img')
    .evaluate(async (img: HTMLImageElement) => {
      await img.decode();
    });
  await page.screenshot({
    path: `tmp/store-contact/${info.project.name}-detail.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  if (info.project.name === 'mobile')
    await expect(page.locator('.mobile-contact-bar')).toBeVisible();
});
test('hidden location and absent phone do not expose misleading links', async ({
  page,
}) => {
  const data = structuredClone(fixture);
  data.data.store.phone = null;
  data.data.store.profile = { whatsapp: false, address: '', location: null };
  await page.route('**/api/auto/parts/' + fixture.data.id, (r) =>
    r.fulfill({ json: data }),
  );
  await page.goto('/piezas/' + fixture.data.id + '/detalle');
  await expect(page.locator('.store-contact-card')).toContainText(
    'Dirección exacta no publicada',
  );
  await expect(page.getByRole('link', { name: 'Ver ubicación' })).toHaveCount(
    0,
  );
  await expect(
    page.locator('a[href^="tel:"],a[href^="https://wa.me/"]'),
  ).toHaveCount(0);
  await expect(page.locator('.mobile-contact-bar')).toHaveCount(0);
});
test('registration GPS is opt-in, previews Maps, and allows removing the captured point', async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -33.51, longitude: -70.75 });
  await page.goto('/publicar-mi-negocio');
  const gps = page.getByRole('button', { name: 'Usar mi ubicación GPS' });
  await expect(gps).toBeEnabled();
  await expect(
    page.getByText('Punto GPS seleccionado.'),
  ).toHaveCount(0);
  await gps.click();
  await expect(
    page.getByText('Punto GPS seleccionado.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Revisar punto en Google Maps' }),
  ).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=-33.51%2C-70.75',
  );
  // A GPS point complements the street address required by registration.
  await expect(page.locator('input[name="address"]')).toHaveAttribute(
    'required',
  );
  await page
    .locator('business-location-input')
    .screenshot({ path: `tmp/store-contact/${info.project.name}-gps.png` });
  await page.getByRole('button', { name: 'Quitar ubicación GPS' }).click();
  await expect(page.locator('input[name="address"]')).toHaveAttribute(
    'required',
  );
});
test('denied GPS keeps manual registration possible', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: unknown, error: any) =>
          error({ code: 1 }),
      },
    });
  });
  await page.goto('/publicar-mi-negocio');
  const gps = page.getByRole('button', { name: 'Usar mi ubicación GPS' });
  await expect(gps).toBeEnabled();
  await gps.click();
  await expect(page.getByRole('alert')).toContainText(
    'No diste permiso para usar GPS. Puedes escribir la dirección y habilitar el GPS antes de solicitar la verificación.',
  );
  await page
    .locator('input[name="address"]')
    .fill('Dirección manual de prueba 123');
  await expect(page.locator('input[name="address"]')).toHaveValue(
    'Dirección manual de prueba 123',
  );
});

for (const verified of [true, false]) {
  test(
    'WhatsApp requires explicit acceptance every time, verified=' + verified,
    async ({ page }, info) => {
      const data = structuredClone(fixture);
      data.data.store.verified = verified;
      await page.route('**/api/auto/parts/' + data.data.id, (r) =>
        r.fulfill({ json: data }),
      );
      const opened: string[] = [];
      await page.exposeFunction('observeOpen', (url: string) =>
        opened.push(url),
      );
      await page.addInitScript(() => {
        window.open = (url) => {
          (window as any).observeOpen(url);
          return null;
        };
      });
      await page.goto('/piezas/' + data.data.id + '/detalle');
      const trigger = page.locator(
        (info.project.name === 'mobile'
          ? '.mobile-contact-bar'
          : '.store-contact-card') + ' button.store-whatsapp',
      );
      const dialog = page.getByRole('dialog', {
        name: 'Antes de ir a WhatsApp',
      });
      await expect(page.locator('a[href^="https://wa.me/"]')).toHaveCount(0);
      await trigger.click();
      await expect(dialog).toContainText(
        verified ? 'Negocio verificado' : 'Sin verificar',
      );
      await expect(dialog).toContainText('conservas tus derechos');
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(dialog).toHaveCount(0);
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect(opened).toEqual([]);
      await trigger.click();
      await dialog
        .getByRole('button', { name: 'Acepto e ir a WhatsApp' })
        .click();
      await expect.poll(() => opened.length).toBe(1);
      expect(opened[0]).toMatch(
        /^https:\/\/wa\.me\/56912345678\?text=.*Referencia/,
      );
      await trigger.click();
      await expect(dialog).toBeVisible();
      expect(opened.length).toBe(1);
    },
  );
}

test('store social and website WhatsApp links use the same warning', async ({
  page,
}) => {
  const store = structuredClone(fixture.data.store);
  store.profile.social = 'https://api.whatsapp.com/send?phone=56912345678';
  store.profile.link = 'https://wa.me/56912345678';
  store.inventory = { items: [] };
  await page.route('**/api/auto/stores/' + store.id, (route) =>
    route.fulfill({ json: { ok: true, data: store } }),
  );
  await page.goto('/negocios/' + store.id + '/detalle');
  for (const label of ['WhatsApp del perfil', 'WhatsApp del negocio']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Antes de ir a WhatsApp' });
    await expect(dialog).toContainText('Sin verificar');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(
    page.locator('a[href*="whatsapp.com"],a[href*="wa.me"]'),
  ).toHaveCount(0);
});

test('reporting a shop requires login and preserves the shop URL', async ({page})=>{
  const store={...fixture.data.store,inventory:{items:[]}};
  await page.route('**/api/auto/stores/'+store.id,route=>route.fulfill({json:{ok:true,data:store}}));
  await page.goto('/negocios/'+store.id+'/detalle');
  await page.getByRole('button',{name:'Denunciar negocio por posible estafa'}).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toContain('/negocios/'+store.id+'/');
});
