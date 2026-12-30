import { By } from '@angular/platform-browser';
import { BusinessSubscription } from './business-subscription';
import { SellerPlans } from './seller-plans';
import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, expect, it, vi } from 'vitest';
import { InventoryPage } from './inventory';
import { AutoClient } from './client';

const auto = {
  id: 'auto',
  make: 'Toyota',
  model: 'Yaris',
  year: 2014,
  state: 'publicado',
  details: {},
  media: [],
};
let page: InventoryPage;
let fixture: any;
let request: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  TestBed.resetTestingModule();
  const data = {
    store: {
      id: 'store',
      name: 'Desarmaduría de prueba',
      type: 'desarmaduria',
      status: 'activo',
      region: 'Metropolitana de Santiago',city: 'Santiago',
      commune: 'Maipú',
      phone: '56912345678',
      email: 'negocio@example.test',
      emailVerified: true,
      revision: 1,
      profile: { whatsapp: true, address: 'Avenida local 123' },
      private: {
        address: 'Avenida local 123',
        responsibleName: 'Responsable',
        responsibleRut: '12345678-5',
      },
    },
    donors: [auto],
    parts: [],
  };
  request = vi.fn().mockResolvedValue(data);
  TestBed.configureTestingModule({
    imports: [InventoryPage],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
      {
        provide: AutoClient,
        useValue: {
          profile: signal(null),
          config: signal({
            suggestions: { Motor: ['Alternador', 'Motor completo'] },
            communes: ['Santiago', 'Maipú'],
            territories: [{region:'Metropolitana de Santiago',commune:'Maipú',cities:['Maipú']},{region:'Los Lagos',commune:'Castro',cities:['Castro']}],
          }),
          loadConfig: vi.fn(),
          request,
          user: signal({ email: 'negocio@example.test' }),
        },
      },
    ],
  });
  fixture = TestBed.createComponent(InventoryPage);
  page = fixture.componentInstance;
  fixture.detectChanges();
  await fixture.whenStable();
  page.openBatch(auto);
});
it('selects every row without losing prices when deselecting and selecting again', () => {
  const row = page.batchRows[0];
  row.price = 15000;
  page.selectAllBatch({ target: { checked: true } } as unknown as Event);
  expect(page.allBatchSelected()).toBe(true);
  page.selectAllBatch({ target: { checked: false } } as unknown as Event);
  expect(page.batch.length).toBe(0);
  row.selected = true;
  expect(page.batch[0].price).toBe(15000);
});
it('rejects the entire publish action if one selected row lacks a price or damage description', async () => {
  page.batchRows[0].selected = true;
  request.mockClear();
  await page.saveBatch(true);
  expect(request).not.toHaveBeenCalled();
  page.batchRows[0].price = 15000;
  page.batchRows[0].condition = 'con_detalles';
  await page.saveBatch(true);
  expect(request).not.toHaveBeenCalled();
  expect(page.error()).toContain('No se guardó el lote');
});
it('publishes only selected complete rows and submits availability explicitly', async () => {
  Object.assign(page.batchRows[0], {
    selected: true,
    price: 10000,
    available: false,
  });
  request.mockResolvedValueOnce({ published: 1, drafts: 0 });
  await page.saveBatch(true);
  const payload = request.mock.calls.find(
    (c) => c[0] === '/inventory/parts',
  )![2];
  expect(payload.requireComplete).toBe(true);
  expect(payload.parts).toHaveLength(1);
  expect(payload.parts[0]).toMatchObject({
    state: 'publicado',
    stock: 0,
    availability: 'vendida',
    donorId: 'auto',
  });
});
it('keeps incomplete selected pieces as drafts when explicitly requested', async () => {
  page.batchRows[0].selected = true;
  request.mockResolvedValueOnce({ published: 0, drafts: 1 });
  await page.saveBatch(false);
  const payload = request.mock.calls.find(
    (c) => c[0] === '/inventory/parts',
  )![2];
  expect(payload.parts[0]).toMatchObject({ state: 'borrador', price: null });
});

it('filters parts without discarding selected values and scopes select all to the visible results', () => {
  page.selectBatchRow(page.batchRows[0], true);
  page.batchRows[0].price = 10000;
  page.batchQuery = 'alternador';
  expect(page.visibleBatchRows()).toHaveLength(1);
  page.selectAllBatch({ target: { checked: true } } as unknown as Event);
  expect(page.batch).toHaveLength(2);
  page.selectAllBatch({ target: { checked: false } } as unknown as Event);
  expect(page.batch).toHaveLength(1);
  page.batchQuery = '';
  expect(page.batch[0].price).toBe(10000);
});
it('collapses bulk-selected rows and allows selected rows to collapse without losing data', () => {
  page.selectAllBatch({ target: { checked: true } } as unknown as Event);
  expect(page.batchRows.every((row) => !row.expanded)).toBe(true);
  const row = page.batchRows[0];
  page.selectBatchRow(row, true);
  row.price = 30000;
  row.expanded = false;
  expect(row).toMatchObject({ selected: true, price: 30000 });
});

it('shows business information first and allows contact edits while protecting store identity', () => {
  page.closeEditor(false);
  page.tab = 'profile';
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  expect(root.textContent).toContain('Perfil del negocio');
  expect(root.textContent).toContain('negocio@example.test');
  expect(root.textContent).toContain('Avenida local 123');
  expect(root.querySelector('.business-profile form')).toBeNull();
  page.openProfileEditor();
  fixture.detectChanges();
  expect(root.querySelector('input[name="profilePhone"]')).not.toBeNull();
  for (const name of ['profileCity','profileRegion','profileCommune','profileAddress','businessName'])
    expect(root.querySelector(`[name="${name}"]`)).toBeNull();
  expect(root.querySelector('business-location-input')).toBeNull();
  expect(root.textContent).toContain('contacta a Trovio');
  for (const label of [
    'Horario',
    'Modalidad de retiro',
    'Marcas atendidas',
    'requieren verificación',
  ])
    expect(root.textContent).not.toContain(label);
  page.profile.phone = '56987654321';
  page.cancelProfileEdit();
  expect(page.profile.phone).toBe('56912345678');
  expect(page.editingProfile).toBe(false);
});
it('only sends the visibility preference when saving an existing business', async () => {
  page.openProfileEditor();
  const point = { latitude: -33.51, longitude: -70.75 };
  page.profile.location = point;
  page.profile.publicAddress = false;
  request.mockClear();
  await page.saveProfile();
  for (const key of ['name','address','region','city','commune','location'])
    expect(request.mock.calls[0][2]).not.toHaveProperty(key);
  expect(request).toHaveBeenCalledWith(
    '/inventory/profile',
    'PUT',
    expect.objectContaining({ publicAddress: false }),
    true,
  );
});

it('adds personal catalog entries to inventory selectors and donor batches', async () => {
  const catalog = [
    { id: '1', kind: 'make', name: 'Marca local' },
    { id: '2', kind: 'model', name: 'Modelo local', make: 'Marca local' },
    { id: '3', kind: 'part', name: 'Pieza especial' },
  ];
  page.closeEditor(false);
  page.catalogDraft = { kind: 'make', name: 'Marca local' };
  request.mockResolvedValueOnce({ catalog });
  await page.saveCatalogEntry();
  expect(request).toHaveBeenCalledWith(
    '/inventory/catalog',
    'POST',
    { kind: 'make', name: 'Marca local' },
    true,
  );
  expect(page.makes()).toContain('Marca local');
  expect(page.models('Marca local')).toEqual(['Modelo local']);
  expect(page.suggestions()).toEqual(
    expect.arrayContaining(['Alternador', 'Pieza especial']),
  );
  page.openBatch(auto);
  expect(page.batchRows.some((row) => row.name === 'Pieza especial')).toBe(
    true,
  );
});

it('allows publishing linked parts even when the loose quota is full', async () => {
  page.data.update((data) => ({
    ...data,
    sellerPlan: {
      id: 'gratis', name: 'Gratis', activeLimit: 100, activeCount: 100,
      donorLimit: 5, donorCount: 1, linkedCount: 0, monthlyClp: 0, available: true,
    },
  }));
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('no consumen los cupos de piezas sueltas');
  page.tab = 'subscription';
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('100 de 100 piezas sueltas');
  page.tab = 'inventory';
  fixture.detectChanges();
  Object.assign(page.batchRows[0], { selected: true, price: 10000 });
  request.mockClear();
  request.mockResolvedValueOnce({ published: 1, drafts: 0 });
  await page.saveBatch(true);
  const sent = request.mock.calls.find((c) => c[0] === '/inventory/parts')![2].parts[0];
  expect(sent.state).toBe('publicado');
  expect(sent.donorId).toBe(auto.id);
  expect(sent.usage).toBe('Usada');
});

it('does not warn on closing a saved piece until another change is made', async () => {
  const saved = {
    id: 'piece',
    revision: 2,
    name: 'Radiador',
    price: 35000,
    condition: 'buen_estado',
    availability: 'disponible',
    stock: 1,
    state: 'borrador',
    details: {},
    media: [],
    vehicle_make: 'Toyota',
    vehicle_model: 'Yaris',
    vehicle_year: 2014,
  };
  page.openPart({ ...saved, revision: 1 });
  page.partDraft.price = 35000;
  request
    .mockResolvedValueOnce({ saved: 1 })
    .mockResolvedValueOnce({ ...page.data(), parts: [saved] });
  await page.savePart();
  expect(page.hasPendingEditorChanges()).toBe(false);
  expect(page.notice()).toBe('Pieza guardada.');
  page.partDraft.price = 37000;
  expect(page.hasPendingEditorChanges()).toBe(true);
  page.partDraft.price = 35000;
  const warning = vi.spyOn(window, 'confirm').mockReturnValue(false);
  page.closeEditor();
  expect(warning).not.toHaveBeenCalled();
  expect(page.partDraft).toBeNull();
  warning.mockRestore();
});

it('blocks plan selection and card entry until cancelled charges settle', () => {
  const selector = new SellerPlans();
  selector.subscription = {
    status: 'cancelled',
    planId: 'crecimiento',
    settlementPending: true,
  };
  expect(selector.selectable('profesional')).toBe(false);
  page.data.set({ ...page.data(), subscription: selector.subscription });
  page.tab = 'subscription';
  fixture.detectChanges();
  const panel = fixture.debugElement.query(By.directive(BusinessSubscription)).componentInstance;
  panel.selectBilling({ id: 'profesional' } as any);
  expect(panel.selection()).toBeNull();
  selector.subscription.settlementPending = false;
  expect(selector.selectable('profesional')).toBe(true);
});

it('ignores direct checkout links and shows disabled upcoming actions for free stores', async () => {
  const data = {...page.data(), sellerPlan: {id:'gratis', name:'Gratis', activeCount:0, activeLimit:50}};
  request.mockResolvedValue(data);
  page.tab = 'subscription';
  await page.refresh();
  fixture.detectChanges();
  expect(page.tab).toBe('inventory');
  const root = fixture.nativeElement;
  expect(root.querySelector('[aria-label="Suscripción"], app-business-subscription')).toBeNull();
  const controls = root.querySelectorAll('upcoming-action button');
  expect(controls.length).toBeGreaterThanOrEqual(3);
  for (const button of controls) {
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Próximamente');
  }
});

it('keeps cancellation but suppresses payment authorization even with cached offers', () => {
  page.tab = 'subscription';
  const client = TestBed.inject(AutoClient);
  page.data.set({
    ...page.data(),
    sellerPlan: { id: 'gratis', name: 'Gratis', activeCount: 0, activeLimit: 50 },
    subscription: { planId: 'crecimiento', status: 'pending' },
  });
  for (const available of [false, true]) {
    client.config.set({
      ...client.config(),
      sellerPlans: [{ id: 'crecimiento', available, monthlyClp: 9990, activeLimit: 250 }],
    });
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('.seller-plan-usage').textContent;
    expect(text).not.toContain('Falta autorizar');
    expect(text).toContain('no se puede reanudar');
    expect(fixture.nativeElement.querySelector('seller-plans')).toBeNull();
    expect(text).toContain('Actualizar estado del pago');
    expect(text).toContain('Cancelar solicitud');
    expect(text).not.toContain('cancela la renovación');
  }
});

it('explains expiry without offering a retry during the free launch', async () => {
  page.tab = 'subscription';
  const client = TestBed.inject(AutoClient);
  client.config.set({
    ...client.config(),
    sellerPlans: [{ id: 'crecimiento', available: true, monthlyClp: 9990, activeLimit: 250 }],
  });
  for (const settlementPending of [true, false]) {
    page.data.set({
      ...page.data(),
      sellerPlan: { id: 'gratis', name: 'Gratis', activeCount: 0, activeLimit: 50 },
      subscription: { planId: 'crecimiento', status: 'cancelled', expiredAt: new Date().toISOString(), settlementPending },
    });
    request.mockResolvedValue(page.data());
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('.seller-plan-usage');
    expect(panel.textContent).toContain('La solicitud venció');
    expect(panel.textContent.includes('En revisión')).toBe(settlementPending);
    expect(panel.textContent.includes('Estamos comprobando si hubo cobros')).toBe(settlementPending);
    expect(fixture.nativeElement.textContent).not.toContain('Estado de suscripción actualizado.');
    expect(panel.textContent).not.toContain('Reintentar pago');
    expect(panel.querySelector('seller-plans')).toBeNull();
  }
});

it('keeps billing controls and checkout consent out of inventory', () => {
  page.data.set({ ...page.data(), sellerPlan: {id:'gratis', name:'Gratis', activeCount:0, activeLimit:50} });
  fixture.detectChanges();
  const root = fixture.nativeElement;
  expect(root.querySelector('.inventory-search')).toBeTruthy();
  expect(root.querySelector('.seller-plan-usage')).toBeNull();
  page.tab = 'subscription';
  fixture.detectChanges();
  expect(root.querySelector('.inventory-search')).toBeNull();
  expect(root.querySelector('.inventory-add')).toBeNull();
  const panel = () => fixture.debugElement.query(By.directive(BusinessSubscription)).componentInstance;
  panel().consent.set(true);
  page.tab = 'inventory';
  fixture.detectChanges();
  page.tab = 'subscription';
  fixture.detectChanges();
  expect(panel().consent()).toBe(false);
});


it('shows the founder congratulations and acknowledges it only on button click', async () => {
  page.closeEditor(false);
  page.data.update(d=>({...d,showFounderWelcome:true,sellerPlan:{
    id:'fundador',name:'Fundador',activeLimit:200,activeCount:0,donorLimit:10,donorCount:0,featuredLimit:null,photoLimit:null,monthlyClp:0,available:true
  }}));
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('¡Felicitaciones! Eres parte del plan Fundador');
  request.mockClear();
  await page.acknowledgeFounder();
  fixture.detectChanges();
  expect(request).toHaveBeenCalledWith('/business/founder-seen','POST',{},true);
  expect(fixture.nativeElement.textContent).not.toContain('¡Felicitaciones! Eres parte del plan Fundador');
});

it('keeps both branch actions disabled even with unused founder capacity', () => {
  page.tab = 'inventory';
  for (const [id, branchLimit] of [['gratis', 1], ['fundador', 2]]) {

    page.data.set({ ...page.data(), sellerPlan: {id, branchLimit, activeCount: 0, activeLimit: 100} });
    fixture.detectChanges();
    for (const label of ['Agregar sucursal', 'Agregar persona por sucursal']) {
      page.tab = label === 'Agregar sucursal' ? 'branches' : 'team';
      fixture.detectChanges();
      const buttons = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('upcoming-action button'));
      expect(fixture.nativeElement.querySelectorAll('.upcoming-tab:disabled').length).toBe(2);
      expect(fixture.nativeElement.querySelector('a[href*="/sucursales"]')).toBeNull();
      const button = buttons.find(b => b.textContent?.includes(label));
      expect(button?.disabled).toBe(true);
      expect(button?.textContent).toContain('Próximamente');
    }
  }
});

it('counts only uploaded photos against the product and car limits', () => {
  page.data.update(data => ({...data, sellerPlan: {id:'gratis', photoLimit:1}}));
  expect(page.photoCount(0)).toContain('Disponibles para subir: 1');
  expect(page.photoCount(1)).toContain('Disponibles para subir: 0');
  expect(page.photoCount(2,true)).toContain('Disponibles para subir: 1');
  page.data.update(data => ({...data, sellerPlan: {id:'fundador', photoLimit:null}}));
  expect(page.photoCount(4,true)).toContain('Sin límite de plan');
});

it('saves selected donor parts before uploading their optional images and reports partial failures', async () => {
  const file = new File(['fixture'], 'pieza.jpg', {type:'image/jpeg'});
  const row = page.batchRows[0];
  Object.assign(row,{selected:true,price:23000,files:[file]});
  const upload = vi.fn().mockRejectedValue(new Error('offline'));
  Object.assign(TestBed.inject(AutoClient), {upload});
  request.mockClear();
  request.mockResolvedValueOnce({published:1,drafts:0});
  await page.saveBatch(true);
  expect(request.mock.calls[0][2].parts[0].files).toBeUndefined();
  expect(upload).toHaveBeenCalledWith('pieza',row.id,file);
  expect(page.error()).toContain(row.name);
  expect(page.batchAuto).toBeNull();
});
