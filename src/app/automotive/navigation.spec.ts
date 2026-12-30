import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { it, expect, vi } from 'vitest';
import { AutoClient } from './client';
import { CatalogPage } from './catalog';
import { Router } from '@angular/router';
import { DetailPage } from './detail';
import { mapsUrl } from './business-location';
it('paginates with submitted filters while a new search is being edited', async () => {
  const queryParams = new Subject(),
    navigate = vi.fn(),
    api = {
      ready: async () => {},
      profile: () => null,
      user: () => null,
      loadConfig: async () => {},
      event: vi.fn(),
      request: vi.fn().mockResolvedValue({ items: [], hasMore: true }),
    };
  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: { navigate } },
      { provide: AutoClient, useValue: api },
      { provide: ActivatedRoute, useValue: { queryParams, snapshot: {} } },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new CatalogPage());
  page.ngOnInit();
  queryParams.next({ q: 'foco', page: '1', rotation: '123' });
  await new Promise((r) => setTimeout(r, 2));
  page.filters.q = 'motor';
  page.search(2, true);

  expect(navigate.mock.calls[0][1].queryParams.q).toBe('foco');
});
it('ignores stale detail results and uses GPS only for the corresponding offer', async () => {
  const params = new Subject(),
    requests: any[] = [];
  let id = 'uno';
  const api = {
    event: vi.fn(),
    request: (url: string) =>
      new Promise((resolve) => requests.push({ url, resolve })),
  };
  const route = {
    params,
    snapshot: { url: [{ path: 'piezas' }], paramMap: { get: () => id } },
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      { provide: ActivatedRoute, useValue: route },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new DetailPage());
  page.ngOnInit();
  const part = (name: string) => ({
    name,
    id: name,
    store: {
      id: name,
      phone: name,
      profile: {
        location: { latitude: -33.45, longitude: -70.66 },
        address: 'Calle 123',
      },
    },
    offers: [
      {
        id: 'principal',
        location: { latitude: -33.45, longitude: -70.66 },
        phone: name,
        address: 'Calle 123',
      },
    ],
  });
  params.next({ id });
  id = 'dos';
  params.next({ id });
  requests[1].resolve(part('dos'));
  await new Promise((r) => setTimeout(r, 1));

  requests[0].resolve(part('uno'));
  await new Promise((r) => setTimeout(r, 1));

  expect(page.item()?.id).toBe(id);
  expect(page.store().phone).toBe(id);
  expect(mapsUrl(page.store().profile)).toContain('-33.45');
  page.choose({ id: 'otra', address: 'Calle 456' }, false);
  expect(mapsUrl(page.store().profile)).not.toContain('-33.45');
});
