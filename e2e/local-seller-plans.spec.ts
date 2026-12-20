import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(
  readFileSync('e2e/fixtures/store-contact.json', 'utf8'),
).data;
const part = {
  ...fixture,
  name: 'Radiador de prueba',
  media: [],
  legacyPhoto: null,
};
const plans = [
  {
    id: 'gratis',
    name: 'Gratis',
    activeLimit: 50,
    monthlyClp: 0,
    available: true,
  },
  {
    id: 'crecimiento',
    name: 'Crecimiento',
    activeLimit: 250,
    monthlyClp: 1000,
    available: false,
  },
  {
    id: 'profesional',
    name: 'Profesional',
    activeLimit: 1000,
    monthlyClp: 1100,
    available: false,
  },
];

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (
      url.pathname === '/api/auto/catalog' &&
      url.searchParams.get('showcase') === '1'
    )
      return route.fulfill({
        json: { ok: true, data: { items: [{ ...part, featured: true }] } },
      });
    const data = {
      '/api/auto/config': {
        makes: [],
        vehicles: [],
        communes: [],
        systems: [],
        suggestions: {},
        sellerPlans: plans,
      },
      '/api/auto/catalog': { items: [part], donors: [], hasMore: false },
      ['/api/auto/parts/' + part.id]: part,
    }[url.pathname];
    if (data) return route.fulfill({ json: { ok: true, data } });
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/'))
      return route.fulfill({ status: 404, json: { ok: false } });
    return route.continue();
  });
  await page.addInitScript(() =>
    localStorage.setItem('trovio.analytics', 'no'),
  );
});

test('registration shows free signup and keeps proposed paid plans informational without overflow', async ({
  page,
}) => {
  await page.goto('/registro');
  const cards = page.locator('.seller-plan-card');
  await expect(cards).toHaveCount(3);
  const nav = page.locator('.plan-nav');
  await page.getByRole('button', { name: 'Plan siguiente' }).click();
  await expect(nav).toContainText('2 de 3');
  await expect(cards.nth(1)).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('ArrowRight');
  await expect(nav).toContainText('3 de 3');
  await page.getByRole('button', { name: 'Ver plan Gratis' }).click();
  await expect(nav).toContainText('1 de 3');
  await page.getByRole('button', { name: 'Plan anterior' }).click();
  await expect(nav).toContainText('3 de 3');
  await expect(cards.nth(2)).toBeInViewport({ ratio: 0.95 });
  await page
    .locator('.seller-plan-grid')
    .evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
  await expect(nav).toContainText('1 de 3');
  await expect(cards.nth(0)).toContainText('50 piezas activas');
  await expect(cards.nth(1)).toContainText('CLP 1.000');
  await expect(cards.nth(1)).toContainText('250 piezas activas');
  await expect(cards.nth(2)).toContainText('CLP 1.100');
  await expect(cards.nth(2)).toContainText('1.000 piezas activas');
  await expect(page.getByText('Próximamente', { exact: true })).toHaveCount(2);
  await expect(page.getByText(/Precios de prueba del piloto/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Crear mi negocio gratis' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test('directory transitions from loading to error and retries into results', async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/api/auto/stores', async (route) => {
    await gate;
    await route.fulfill({
      status: 500,
      json: { ok: false, error: { message: 'Falla simulada' } },
    });
  });
  await page.goto('/negocios');
  await expect(page.getByText('Cargando negocios…')).toBeVisible();
  await expect(page.getByText('Estamos incorporando negocios')).toHaveCount(0);
  release();
  await expect(page.getByRole('alert')).toContainText('Falla simulada');
  await expect(page.getByText('Estamos incorporando negocios')).toHaveCount(0);
  await page.unroute('**/api/auto/stores');
  await page.route('**/api/auto/stores', (route) =>
    route.fulfill({ json: { ok: true, data: [part.store] } }),
  );
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('link', { name: part.store.name })).toBeVisible();
  await expect(page.getByText('Cargando negocios…')).toHaveCount(0);
});

test('search card title opens no-photo detail and its placeholder stays inside its column', async ({
  page,
}, info) => {
  if (info.project.name === 'desktop')
    await page.setViewportSize({ width: 1024, height: 640 });
  await page.goto('/buscar');
  const card = page
    .locator('.catalog-grid .part-card')
    .filter({ hasText: part.name });
  await card.getByRole('link', { name: part.name, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: part.name }),
  ).toBeVisible();
  await expect(
    page.locator('.store-contact-card a[href^="tel:"]'),
  ).toHaveAttribute('href', 'tel:+56912345678');
  await expect(
    page.locator('.store-contact-card a[href^="https://wa.me/"]'),
  ).toHaveAttribute('href', /wa\.me\/56912345678/);
  const placeholder = page.locator('.product-gallery .image-placeholder');
  await expect(placeholder).toBeVisible();
  const photoBox = (await placeholder.boundingBox())!;
  const galleryBox = (await page.locator('.product-gallery').boundingBox())!;
  const articleBox = (await page
    .locator('.detail-grid article')
    .boundingBox())!;
  expect(photoBox.x + photoBox.width).toBeLessThanOrEqual(
    galleryBox.x + galleryBox.width + 1,
  );
  if (info.project.name === 'desktop')
    expect(photoBox.x + photoBox.width).toBeLessThan(articleBox.x);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: /Reportar/ }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('seller plans remain visible on the business registration route if configuration fails', async ({
  page,
}) => {
  await page.route('**/api/auto/config', (route) =>
    route.fulfill({
      status: 500,
      json: {
        ok: false,
        error: { message: 'Configuración local no disponible' },
      },
    }),
  );
  await page.goto('/publicar-mi-negocio');
  await expect(page.locator('.seller-plan-card')).toHaveCount(3);
  await expect(page.locator('.seller-plan-card').first()).toContainText(
    '50 piezas activas',
  );
  await expect(
    page.getByText('Configuración local no disponible'),
  ).toBeVisible();
});

test('homepage rotation avoids duplicates and stays outside search', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Destacados de portada' }),
  ).toBeVisible();
  await expect(page.locator('auto-part-card')).toHaveCount(1);
  await page.goto('/buscar');
  await expect(page.locator('auto-part-card')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Destacados de portada' }),
  ).toHaveCount(0);
});
