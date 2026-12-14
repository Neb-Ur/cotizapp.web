import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AutoClient, safeNext } from './client';
import { CatalogPage } from './catalog';

beforeEach(() => {
  localStorage.clear();
  TestBed.resetTestingModule();
});
it('keeps a business return URL and rejects external and retired destinations', () => {
  expect(safeNext('/mi-negocio?tab=profile')).toBe('/mi-negocio?tab=profile');
  expect(safeNext('//evil.test')).toBe('/cuenta');
  expect(safeNext('/mi-lista')).toBe('/cuenta');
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
it('shows search recovery without quotations', async () => {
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
  expect(fixture.nativeElement.textContent).not.toContain(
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
  api.createBusinessAccount = vi.fn().mockImplementation(async () => {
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
