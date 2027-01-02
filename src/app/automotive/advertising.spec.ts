import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { InventoryPage } from './inventory';
import { SellerAds } from './seller-ads';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { it, expect, vi, afterEach } from 'vitest';
import { Campaigns, AdvertisingPage } from './advertising';
import { AdManager } from './ad-manager';
import { AutoClient } from './client';
import { analyticsVersion } from './traffic-pages';

afterEach(() => {
  localStorage.removeItem('trovio.analytics');
  TestBed.resetTestingModule();
});

it('keeps the commercial entry available, rotates and batches only consented interactions', async () => {
  const request = vi
    .fn()
    .mockResolvedValue({ slides: [{ id: 'house-ads' }, { id: 'house-parts' }], seconds: 6, link: true });
  TestBed.configureTestingModule({
    imports: [Campaigns],
    providers: [provideRouter([]), { provide: AutoClient, useValue: { request, profile: () => null } }],
  });
  const f = TestBed.createComponent(Campaigns);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const c = f.componentInstance;
  expect(f.nativeElement.querySelector('.controls a').getAttribute('href')).toBe('/publicidad');
  c.clicked();
  expect(request).toHaveBeenCalledTimes(1);
  c.next(1);
  expect(c.current().id).toBe('house-parts');
  localStorage.setItem('trovio.analytics', analyticsVersion);
  c.clicked();
  c.clicked();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][2].rows).toEqual([{ id: 'house-parts', view: true, click: true }]);
});

it('sends prospects to WhatsApp without a payment or sign-up form', async () => {
  TestBed.configureTestingModule({
    imports: [AdvertisingPage],
    providers: [
      provideRouter([]),
      {
        provide: AutoClient,
        useValue: {
          profile: () => null,
          adPrices: async () => ({ price: 39980, discount: 50, amount: 19990 }),
        },
      },
    ],
  });
  const f = TestBed.createComponent(AdvertisingPage);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  expect(f.nativeElement.textContent).toContain('50%');
  expect(f.nativeElement.querySelector('.intro a').href).toContain('/registro?from=ads');
  expect(f.nativeElement.querySelector('.intro a[target]').href).toMatch(/^https:\/\/wa.me\//);
  expect(f.nativeElement.querySelector('form')).toBeNull();
});

it('renews a paid campaign as a new unpaid draft without copying confirmation', async () => {
  const request = vi
    .fn()
    .mockResolvedValue({ stats: { today: '2027-01-01' }, settings: {}, rows: [], own: [], total: 0 });
  TestBed.configureTestingModule({
    imports: [AdManager],
    providers: [provideRouter([]), { provide: AutoClient, useValue: { request } }],
  });
  const f = TestBed.createComponent(AdManager);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const c = f.componentInstance;
  c.edit(
    {
      id: 'original',
      confirmed_at: new Date(),
      enabled: true,
      data: { company: 'Test', payment: 'transfer', amount: 42000 },
    },
    true,
  );
  f.detectChanges();
  expect(c.draft.payment).toBe('pending');
  expect(c.draft.enabled).toBe(false);
  expect(c.draft.id).toBeUndefined();
  expect(c.draft.confirmed_at).toBeUndefined();
  expect(c.draft.amount).toBe(42000);
});

it('opens seller ads with one paginated request and no inventory fetch', async () => {
  const request = vi
    .fn()
    .mockResolvedValue({
      rows: [],
      live: 0,
      total: 0,
      pending: 0,
      store: { public_phone: '56912345678' },
      tariff: { amount: 19990, discount: 50, price: 39980 },
      today: '2027-01-01',
    });
  TestBed.configureTestingModule({
    imports: [InventoryPage],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParams: of({ tab: 'ads' }) } },
      {
        provide: AutoClient,
        useValue: { request, profile: () => ({ store: { id: 'store' } }), config: () => ({}) },
      },
    ],
  });
  const f = TestBed.createComponent(InventoryPage);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/business/ads', 'POST', { action: 'list', page: 0 }, true);
  const c = f.debugElement.query(By.directive(SellerAds)).componentInstance;
  await c.edit();
  f.detectChanges();
  expect(c.draft.amount).toBe(19990);
  expect(request).toHaveBeenCalledTimes(1);
  expect(f.nativeElement.textContent).toContain('Enviar a revisión');
});
