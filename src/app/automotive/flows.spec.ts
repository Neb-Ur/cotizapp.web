import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AutoClient, QuoteDraft, safeNext } from './client';
import { QuotesPage } from './quotes';
import { CatalogPage } from './catalog';
import { ListPage } from './list';

beforeEach(() => {
  localStorage.clear();
  TestBed.resetTestingModule();
});
describe('guest quote continuity', () => {
  it('preserves an automotive draft and does not consume legacy materials or contact data', () => {
    localStorage.setItem(
      'cotizapp-project-draft:legacy',
      JSON.stringify({ items: [{ productName: 'Cemento' }] }),
    );
    const draft = new QuoteDraft();
    draft.add({
      id: crypto.randomUUID(),
      name: 'Foco izquierdo',
      store: { id: 's' },
      donor: { make: 'Toyota', model: 'Yaris', year: 2014 },
    });
    draft.value().lines[0].quantity = 2;
    draft.persist();
    const restored = new QuoteDraft();
    expect(restored.value().lines[0].name).toBe('Foco izquierdo');
    expect(restored.value().lines[0].quantity).toBe(2);
    expect(restored.value().vehicle.model).toBe('Yaris');
    expect(restored.value().storeIds).toEqual(['s']);
    expect(localStorage.getItem('trovio.auto.quote.v1')).not.toContain(
      'contact',
    );
  });
  it('expires a seven-day draft and survives unavailable local storage in memory', () => {
    const draft = new QuoteDraft();
    draft.add();
    const old = { ...draft.value(), updatedAt: Date.now() - 8 * 86400000 };
    localStorage.setItem('trovio.auto.quote.v1', JSON.stringify(old));
    expect(new QuoteDraft().value().lines).toHaveLength(0);
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('disabled');
      });
    draft.add();
    expect(draft.value().lines).toHaveLength(2);
    expect(draft.warning()).toContain('sesión');
    spy.mockRestore();
  });
  it('copies a sent need with new identifiers and excludes private photos from the new draft', () => {
    const draft = new QuoteDraft(),
      lineId = crypto.randomUUID();
    draft.copy({
      vehicle: { make: 'Kia', model: 'Rio' },
      lines: [
        {
          id: lineId,
          data: {
            id: lineId,
            name: 'Radiador',
            quantity: 1,
            photoIds: ['private'],
          },
        },
      ],
      recipients: [{ store_id: 's' }],
    });
    expect(draft.value().lines[0].id).not.toBe(lineId);
    expect(draft.value().lines[0].photoIds).toEqual([]);
  });
  it('keeps an invitation return URL and rejects external redirects', () => {
    expect(safeNext('/invitacion?token=one.two')).toBe(
      '/invitacion?token=one.two',
    );
    expect(safeNext('//evil.test')).toBe('/mis-solicitudes');
    expect(safeNext('/\\evil.test')).toBe('/mis-solicitudes');
  });
});
const client = () => ({
  user: signal<any>({ uid: 'buyer' }),
  profile: signal<any>({
    accepted: true,
    verified: true,
    name: 'Buyer',
    email: 'buyer@example.test',
  }),
  config: signal<any>({ systems: [] }),
  ready: vi.fn().mockResolvedValue(undefined),
  loadConfig: vi.fn().mockResolvedValue({}),
  request: vi.fn(),
  event: vi.fn(),
});
it('renders a partial response without labeling it as full coverage', async () => {
  const api = client();
  api.request.mockResolvedValue({
    id: 'a'.repeat(36),
    vehicle: { make: 'Toyota', model: 'Yaris' },
    state: 'abierta',
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    lines: [
      { id: 'line1', data: { name: 'Foco', quantity: 1, photoIds: [] } },
      { id: 'line2', data: { name: 'Radiador', quantity: 1, photoIds: [] } },
    ],
    recipients: [
      {
        id: 'r',
        store_id: 's',
        business_name: 'Negocio fixture',
        auto_status: 'activo',
        public_phone: null,
        history: [],
        current: {
          id: 'answer',
          expires_at: new Date(Date.now() + 60000).toISOString(),
          summary: {
            valid: true,
            total: 20000,
            covered: 1,
            totalLines: 2,
            complete: false,
          },
          data: {
            lines: [
              {
                lineId: 'line1',
                state: 'disponible',
                price: 20000,
                quantity: 1,
                condition: 'usado',
                fitment: 'confirmada',
                leadTime: 'Hoy',
                photoIds: [],
              },
              { lineId: 'line2', state: 'no_disponible', photoIds: [] },
            ],
          },
        },
      },
    ],
  });
  TestBed.configureTestingModule({
    imports: [QuotesPage],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: {
          params: of({ id: 'q' }),
          snapshot: { paramMap: { get: () => 'q' }, data: {} },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(QuotesPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const content = fixture.nativeElement.textContent;
  expect(content).toContain('1 de 2 piezas confirmadas');
  expect(content).toContain('Total por las piezas confirmadas');
  expect(content).not.toContain('Total por todas las piezas');
  expect(content).toContain('No disponible');
});
it('lets a visitor prepare a manual quote while asking for login only at sending', async () => {
  const api = client();
  api.user.set(null);
  api.profile.set(null);
  api.request.mockResolvedValue([]);
  const draft = new QuoteDraft();
  draft.add();
  TestBed.configureTestingModule({
    imports: [ListPage],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      { provide: QuoteDraft, useValue: draft },
    ],
  });
  const fixture = TestBed.createComponent(ListPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('input[name=make]')).toBeTruthy();
  expect(fixture.nativeElement.textContent).toContain('Ingresar y continuar');
  expect(fixture.nativeElement.textContent).not.toContain(
    'Enviar solicitud a los negocios',
  );
});
it('offers a manual quotation when a search has no inventory', async () => {
  const api = client();
  api.request.mockResolvedValue({ items: [], donors: [], hasMore: false });
  TestBed.configureTestingModule({
    imports: [CatalogPage],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: { queryParams: of({ q: 'pieza desconocida' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CatalogPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain(
    'Todavía no encontramos esa pieza',
  );
  expect(fixture.nativeElement.textContent).toContain(
    'Cotizar lo que necesito',
  );
});

it('loads models on brand selection and clears the previous model when switching brands', async () => {
  const api = client();
  api.config.set({
    systems: [],
    makes: ['Toyota', 'Mahindra'],
    vehicles: [
      { make: 'Toyota', model: 'Yaris' },
      { make: 'Mahindra', model: 'KUV100' },
      { make: 'Mahindra', model: 'Scorpio' },
    ],
  } as any);
  api.request.mockResolvedValue({ items: [], donors: [], hasMore: false });
  TestBed.configureTestingModule({
    imports: [CatalogPage],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: { queryParams: of({ make: 'Toyota', model: 'Yaris' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CatalogPage);
  fixture.detectChanges();
  await fixture.whenStable();
  const make = fixture.nativeElement.querySelector(
    'select[name=make]',
  ) as HTMLSelectElement;
  const model = fixture.nativeElement.querySelector(
    'select[name=model]',
  ) as HTMLSelectElement;
  make.value = 'Mahindra';
  make.dispatchEvent(new Event('change'));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(model.disabled).toBe(false);
  expect(Array.from(model.options, (o) => o.value)).toEqual([
    '',
    'KUV100',
    'Scorpio',
  ]);
  expect(fixture.componentInstance.filters.model).toBe('');
  make.value = '';
  make.dispatchEvent(new Event('change'));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(model.disabled).toBe(true);
});

it('keeps a saved business registration and offers email verification when sending verification fails', async () => {
  const { BusinessRegistrationPage } = await import('./business-registration');
  const api: any = client();
  api.user.set(null);
  api.profile.set(null);
  api.register = vi.fn().mockImplementation(async () => {
    api.user.set({ uid: 'new', email: 'new@example.test' });
    api.profile.set({ accepted: true, verified: false });
  });
  api.refreshProfile = vi
    .fn()
    .mockResolvedValue({ accepted: true, verified: false });
  api.sendVerification = vi
    .fn()
    .mockRejectedValue(new Error('temporary mail failure'));
  api.request.mockResolvedValue({
    storeId: 'store',
    status: 'pendiente_activacion',
  });
  TestBed.configureTestingModule({
    imports: [BusinessRegistrationPage],
    providers: [provideRouter([]), { provide: AutoClient, useValue: api }],
  });
  const fixture = TestBed.createComponent(BusinessRegistrationPage);
  const router = TestBed.inject((await import('@angular/router')).Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.componentInstance.email = 'new@example.test';
  fixture.componentInstance.password = 'long-password';
  fixture.componentInstance.value = {
    name: 'Negocio',
    responsibleName: 'Responsable',
    responsibleRut: '12345678-5',
    agreed: true,
    authority: true,
  };
  await fixture.componentInstance.submit();
  expect(api.request).toHaveBeenCalledWith(
    '/business/register',
    'POST',
    expect.objectContaining({ responsibleRut: '12345678-5' }),
    true,
  );
  expect(navigate).toHaveBeenCalledWith(['/verificar-correo'], {
    queryParams: { next: '/mi-negocio' },
  });
  expect(fixture.componentInstance.error()).toBe('');
});
