import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync('e2e/fixtures/store-contact.json', 'utf8')).data;
const store = {...fixture.store, profile:{whatsapp:true}, name: 'Repuestos del Sur', demo: false, verified: true, founder: true};
const car = {
  id: 'car-1', make: 'Toyota', model: 'Yaris', year: 2014, business_name: store.name,
  commune: 'Maipú', part_count: 3, verified: true, founder: true,
};
const part = (name: string, id: string, linked = true) => ({
  ...fixture, id, name, store, vehicle: {make: car.make, model: car.model, year: car.year},
  donor: linked ? car : null, media: [], condition: 'buen_estado', details: {},
});
const linked = [part('Foco derecho', '1'), part('Foco izquierdo', '2'), part('Radiador', '3')];
const loose = part('Foco suelto', '4', false);

test('mixed results link a car once and show only its own parts on detail and scoped search', async ({page, baseURL}, info) => {
  const origin = new URL(baseURL!).origin;
  expect(['127.0.0.1', 'localhost']).toContain(new URL(origin).hostname);
  await page.addInitScript(() => localStorage.setItem('trovio.analytics','no'));
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (!u.pathname.startsWith('/api/')) return route.continue();
    const ok = (data: unknown) => route.fulfill({json: {ok:true, data}});
    if (u.pathname.endsWith('/catalog')) {
      const items = u.searchParams.has('donorId') ? linked :
        u.searchParams.get('q') === 'solo-auto' ? [] : [linked[0],loose,linked[1]];
      return ok({ items, donors: [car], hasMore:false });
    }
    if (u.pathname.endsWith('/donors/car-1')) return ok({...car,store,parts:linked,media:[],details:{}});
    if (u.pathname.endsWith('/parts/1')) return ok({...linked[0], listedParts:linked,donorPhoto:{url:'/assets/icons/car.svg'}});
    if (u.pathname.endsWith('/ratings')) return ok({items:[],total:0});
    return ok({makes:[],vehicles:[],suggestions:{}});
  });
  for (const width of info.project.name === 'mobile' ? [320,375,390] : [768,1360]) {
    await page.setViewportSize({width,height:900});
    await page.goto('/buscar?q=foco&maxPrice=300000');
    const grid = page.locator('.catalog-grid');
    await expect(grid.locator('.catalog-car')).toHaveCount(1);
    await expect(grid.locator('.part-card')).toHaveCount(3);
    await expect(grid.locator('.part-origin')).toHaveCount(2);
    await expect(grid.locator('.loose-label')).toHaveCount(1);
    await expect(grid.locator(':scope > *').nth(1)).toHaveClass(/catalog-car/);
    await expect(grid.locator('.catalog-car')).toContainText('3 piezas publicadas');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await grid.screenshot({path:'tmp/store-seals/mixed-' + width + '.png'});
  }
  await page.locator('.catalog-car').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Piezas de este auto'})).toBeVisible();
  await expect(page.locator('.donor-row')).toHaveCount(3);
  await expect(page.locator('.part-card')).toHaveCount(0);
  await page.locator('.donor-row input').first().check();
  await page.locator('.donor-row input').last().check();
  await page.evaluate(()=>{window.open=(url)=>{(window as any).target=String(url);return null;};});
  await page.getByRole('button',{name:'Contactar por WhatsApp'}).first().click();
  await page.getByRole('button',{name:'Acepto e ir a WhatsApp'}).click();
  const message = await page.evaluate(()=>new URL((window as any).target).searchParams.get('text'));
  expect(message).toContain('Radiador');
  expect(message).toContain('Foco derecho');
  expect(message).not.toContain('Foco izquierdo');
  await page.getByRole('link',{name:'Ver pieza Foco derecho'}).click();
  await expect(page.locator('.donor-row')).toHaveCount(3);
  await expect(page.locator('.product-main-photo > img')).toHaveAttribute('src','/assets/icons/car.svg');
  await page.locator('.info-block a[href*="/autos/"]').click();
  await expect(page.locator('.donor-row input')).toHaveCount(3);
  await expect(page.locator('.donor-row input:checked')).toHaveCount(0);
  await expect(page.getByText('Foco suelto')).toHaveCount(0);
  await page.getByText('Buscar dentro de este auto',{exact:false}).click();
  await expect(page).toHaveURL(/donorId=car-1/);
  await expect(page.locator('.part-card')).toHaveCount(3);
  await expect(page.locator('.catalog-car')).toHaveCount(0);
  await page.locator('.part-title-link').first().click();
  await page.locator('.info-block a[href*="/autos/"]').click();
  await expect(page).toHaveURL(/autos\/car-1\/toyota-yaris-2014/);
  await page.goto('/buscar?q=solo-auto');
  await expect(page.locator('.catalog-car')).toBeVisible();
  await expect(page.locator('.catalog-empty')).toHaveCount(0);
});
