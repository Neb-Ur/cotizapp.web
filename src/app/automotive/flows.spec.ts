import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AutoClient, safeNext } from './client';
import { StoreVerification } from './verification';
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
    'input[name=make]',
  ) as HTMLInputElement;
  const model = fixture.nativeElement.querySelector(
    'input[name=model]',
  ) as HTMLInputElement;
  make.value = 'Mahindra';
  make.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(model.disabled).toBe(false);
  expect(fixture.componentInstance.models()).toEqual([
    'KUV100',
    'Scorpio',
  ]);
  expect(fixture.componentInstance.filters.model).toBe('');
  make.value = '';
  make.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(model.disabled).toBe(true);
});

it.each([false, true])('submits publicAddress=%s and keeps registration when email fails', async (publicAddress) => {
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
    publicAddress: null,
    responsibleName: 'Responsable',
    responsibleRut: '12345678-5',
    phone: '+56 9 1234 5678',
    agreed: true,
    authority: true,
  };
  fixture.componentInstance.value.phone = '000000000';
  await fixture.componentInstance.submit();
  expect(api.createBusinessAccount).not.toHaveBeenCalled();
  expect(fixture.componentInstance.error()).toContain('teléfono');
  fixture.componentInstance.value.phone = '+56 9 1234 5678';
  await fixture.componentInstance.submit();
  expect(api.createBusinessAccount).not.toHaveBeenCalled();
  expect(api.request).not.toHaveBeenCalled();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.nativeElement.querySelectorAll('input[name=publicAddress]')[Number(publicAddress)].click();
  expect(fixture.componentInstance.value.publicAddress).toBe(publicAddress);
  await fixture.componentInstance.submit();
  expect(api.request).toHaveBeenCalledWith(
    '/business/register',
    'POST',
    expect.objectContaining({ responsibleRut: '12345678-5', publicAddress }),
    true,
  );
  expect(navigate).toHaveBeenCalledWith(['/verificar-correo'], {
    queryParams: { next: '/mi-negocio' },
  });
  expect(fixture.componentInstance.error()).toBe('');
});

it('loads the directory and distinguishes pending, failed and empty results', async () => {
  const api = client();
  let resolve!: (value: any) => void;
  let reject!: (error: Error) => void;
  api.request.mockImplementationOnce(
    () =>
      new Promise((r, j) => {
        resolve = r;
        reject = j;
      }),
  );
  const { DirectoryPage } = await import('./detail');
  TestBed.configureTestingModule({
    imports: [DirectoryPage],
    providers: [provideRouter([]), { provide: AutoClient, useValue: api }],
  });
  const fixture = TestBed.createComponent(DirectoryPage);
  fixture.detectChanges();
  expect(api.request).toHaveBeenCalledWith('/stores');
  expect(fixture.nativeElement.textContent).toContain('Cargando negocios');
  expect(fixture.nativeElement.textContent).not.toContain(
    'Estamos incorporando negocios',
  );
  reject(new Error('offline'));
  await fixture.whenStable();
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('[role=alert]')).not.toBeNull();
  expect(fixture.nativeElement.textContent).not.toContain(
    'Estamos incorporando negocios',
  );
  api.request.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const retry = fixture.componentInstance.load();
  resolve([]);
  await retry;
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain(
    'Estamos incorporando negocios',
  );
  expect(fixture.nativeElement.textContent).not.toContain('Cargando negocios');
  expect(fixture.nativeElement.querySelector('.directory-tools')).toBeNull();
  const page = fixture.componentInstance;
  page.stores.set([{ id: 'demo', name: 'Taller', type: 'otros', verified: true }]);
  page.type.set('repuestera');
  page.term.set('motor');
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Sin negocios para esos filtros');
  fixture.nativeElement.querySelector('.empty button').click();
  fixture.detectChanges();
  expect(page.visible()).toHaveLength(1);
  expect(fixture.nativeElement.textContent).toContain('Trovio no garantiza la pieza ni la compra');

});

it('signs out directly from the home page even when navigation to the same URL would be skipped', async () => {
  const { AppComponent } = await import('../app.component');
  const router = { url: '/', navigateByUrl: vi.fn().mockResolvedValue(false) };
  const client = {
    logout: vi.fn().mockResolvedValue(undefined),
    authError: signal(''),
  };
  const app = { router, client, signingOut: signal(false), document: { defaultView: null } };
  await AppComponent.prototype.logout.call(app as any);
  expect(router.navigateByUrl).not.toHaveBeenCalled();
  expect(client.logout).toHaveBeenCalledOnce();
  expect(app.signingOut()).toBe(false);
});

it('displays the generic recovery response without requiring an account or changing a password', async () => {
  const { AccessPage } = await import('./access');
  const api = { ...client(), recover: vi.fn().mockResolvedValue(undefined) };
  TestBed.configureTestingModule({
    imports: [AccessPage],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            data: { mode: 'recover' },
            queryParamMap: { get: () => null },
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AccessPage);
  fixture.detectChanges();
  fixture.componentInstance.email = 'fixture@example.test';
  await fixture.componentInstance.submit();
  fixture.detectChanges();
  expect(api.recover).toHaveBeenCalledWith('fixture@example.test');
  expect(fixture.nativeElement.textContent).toContain(
    'Si existe una cuenta con ese correo',
  );
});

it('records consented activity per channel and skips repeated, owner and admin clicks', async () => {
  const api = client();
  sessionStorage.clear();
  const send = async (name:string) => {
    AutoClient.prototype.event.call(api as unknown as AutoClient,name,'part','store');
    await Promise.resolve();
  };
  await send('view');
  expect(api.request).not.toHaveBeenCalled();
  localStorage.setItem('trovio.analytics','visits-v1');
  await send('view');
  await send('view');
  await send('whatsapp');
  expect(api.request).toHaveBeenCalledTimes(2);
  api.profile.set({store:{id:'store'}});
  await send('call');
  api.profile.set({admin:true});
  await send('call');
  expect(api.request).toHaveBeenCalledTimes(2);
  sessionStorage.clear();
});

it('requires renewed consent for visits, strips parameters and ignores private pages and admins',async()=>{
  const api=client();
  const view=async (url:string)=>{
    AutoClient.prototype.pageView.call(api as unknown as AutoClient,url);
    await Promise.resolve();
  };
  await view('/');
  localStorage.setItem('trovio.analytics','yes');
  await view('/');
  localStorage.setItem('trovio.analytics','visits-v1');
  await view('/cuenta?email=test');
  await view('/mi-negocio');
  await view('/admin');
  const id='10000000-0000-4000-8000-000000000000';
  await view('/piezas/'+id+'/detalle?secret=test#extra');
  expect(api.request).toHaveBeenCalledWith('/traffic','POST',{page:'piezas',part:id,consent:'visits-v1'});
  api.profile.set({admin:true});
  await view('/');
  localStorage.setItem('trovio.analytics','no');
  api.profile.set(null);
  await view('/');
  expect(api.request).toHaveBeenCalledTimes(1);
});

it('opens WhatsApp with the proposed business identity and verification code', () => {
  TestBed.configureTestingModule({ providers: [{ provide: AutoClient, useValue: {} }] });
  const page = TestBed.runInInjectionContext(() => new StoreVerification());
  page.store = {
    name: 'Anterior',
    private: {
      responsibleName: 'Juan',
      pendingIdentity: { name: 'Autos & Más', responsibleName: 'María Pérez' },
    },
  };
  const url = new URL(page.link({ code: 'TRV-123456', method: 'video' }));
  expect(url.origin + url.pathname).toBe('https://wa.me/56991036780');
  const message = url.searchParams.get('text');
  expect(message).toContain('María Pérez, responsable de Autos & Más');
  expect(message).toContain('TRV-123456');
});

it('distinguishes registration sessions and does not preselect a public location', async () => {
  const { BusinessRegistrationPage } = await import('./business-registration');
  const api = client();
  TestBed.configureTestingModule({
    imports: [BusinessRegistrationPage],
    providers: [provideRouter([]), { provide: AutoClient, useValue: api }],
  });
  const fixture = TestBed.createComponent(BusinessRegistrationPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Tu correo está verificado');
  expect(fixture.nativeElement.querySelector('input[name=publicAddress]:checked')).toBeNull();
  api.profile.set({verified: false});
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Usaremos tu cuenta actual');
  api.user.set(null);
  api.profile.set(null);
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Crea tu cuenta');
  const choices = fixture.nativeElement.querySelectorAll('input[name=publicAddress]');
  choices[0].click();
  expect(fixture.componentInstance.value.publicAddress).toBe(false);
  choices[1].click();
  expect(fixture.componentInstance.value.publicAddress).toBe(true);
});

it('flags simple condition contradictions without inferring stock or interpreting incidental words', async () => {
  const { conditionConflict, availabilityLabel } = await import('./piece-fields');
  expect(conditionConflict({condition:'buen_estado', description:'Nueva.'})).toBe(true);
  expect(conditionConflict({condition:'buen_estado', description:'Incluye una correa nueva'})).toBe(false);
  expect(availabilityLabel('')).toBe('Consultar disponibilidad');
});

it('keeps usage unspecified until selected and lets a seller clear it', async () => {
  const { PieceUsage } = await import('./piece-usage');
  const fixture = TestBed.createComponent(PieceUsage);
  fixture.detectChanges();
  const select = fixture.nativeElement.querySelector('select');
  expect(select.value).toBe('');
  for (const usage of ['Usada', 'Refaccionada', 'Nueva', '']) {
    select.value = usage;
    select.dispatchEvent(new Event('change'));
    expect(fixture.componentInstance.usage()).toBe(usage);
  }
});

it('returns home on logout and respects cancelled navigation with unsaved work', async () => {
  const { AppComponent } = await import('../app.component');
  const router = {url: '/mi-negocio', navigateByUrl: vi.fn().mockResolvedValueOnce(false)};
  const api = { logout: vi.fn(), authError: signal('') };
  const app = {router, client: api, signingOut: signal(false), document: {defaultView: null}};
  await AppComponent.prototype.logout.call(app as any);
  expect(api.logout).not.toHaveBeenCalled();
  router.navigateByUrl.mockImplementation(async (url: string) => { router.url = url; return true; });
  await AppComponent.prototype.logout.call(app as any);
  expect(router.url).toBe('/');
  expect(api.logout).toHaveBeenCalledOnce();
  expect(api.authError()).toBe('');
});
