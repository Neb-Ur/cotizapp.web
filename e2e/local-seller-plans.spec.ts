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
    monthlyClp: 9990,
    available: false,
  },
  {
    id: 'profesional',
    name: 'Profesional',
    activeLimit: 1000,
    monthlyClp: 19990,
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

test('registration defers plan selection until email verification', async ({
  page,
}) => {
  await page.goto('/registro');
  await expect(page.locator('seller-plans')).toHaveCount(0);
  await expect(page.getByText(/confirma tu correo para publicar/)).toBeVisible();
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
    route.fulfill({ json: { ok: true, data: [{...part.store,logo:'/assets/trovio-mark.svg',profile:{gallery:[{kind:'portada',url:'/assets/icons/car.svg'}]}}] } }),
  );
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('link', { name: part.store.name })).toBeVisible();
  await expect(page.getByText('Cargando negocios…')).toHaveCount(0);
  await expect(page.locator('.directory-logo')).toHaveCount(1);
  await expect(page.locator('.directory-cover')).toHaveCount(1);
  for (const width of [320,375,390,768,1360]) {
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.locator('.directory-row').screenshot({path:'tmp/shops-'+width+'.png'});
  }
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
  await expect(card.getByText('Sin verificar')).toBeVisible();
  await card.getByRole('link', { name: part.name, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: part.name }),
  ).toBeVisible();
  await expect(
    page.locator('.store-contact-card a[href^="tel:"]'),
  ).toHaveAttribute('href', 'tel:+56912345678');
  await expect(
    page.locator('.store-contact-card button.store-whatsapp'),
  ).toBeVisible();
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
  await page.getByRole('button', { name: /Denunciar publicación/ }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('configuration failure does not expose subscriptions before registration', async ({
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
  await expect(page.locator('seller-plans')).toHaveCount(0);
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
