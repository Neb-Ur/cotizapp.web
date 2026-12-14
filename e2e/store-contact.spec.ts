import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Public fixture photos; contact information is injected locally and never written to production.
const fixture = JSON.parse(
  readFileSync('e2e/fixtures/store-contact.json', 'utf8'),
);
test.beforeEach(async ({ page }) => {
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
  await expect(page.locator('store-contact h2')).toHaveText(
    fixture.data.store.name,
  );
  const card = page.locator('.store-contact-card');
  await expect(card.locator('a[href^="tel:"]')).toHaveAttribute(
    'href',
    'tel:+56912345678',
  );
  await expect(card.locator('a[href^="https://wa.me/"]')).toHaveAttribute(
    'href',
    /https:\/\/wa.me\/56912345678\?text=.*Referencia/,
  );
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
    page.getByText('Punto GPS seleccionado para el negocio.'),
  ).toHaveCount(0);
  await gps.click();
  await expect(
    page.getByText('Punto GPS seleccionado para el negocio.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Revisar punto en Google Maps' }),
  ).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=-33.51%2C-70.75',
  );
  await expect(page.locator('input[name="address"]')).not.toHaveAttribute(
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
    'Puedes escribir la dirección del negocio',
  );
  await page
    .locator('input[name="address"]')
    .fill('Dirección manual de prueba 123');
  await expect(page.locator('input[name="address"]')).toHaveValue(
    'Dirección manual de prueba 123',
  );
});
