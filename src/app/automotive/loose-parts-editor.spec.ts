import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, expect, it, vi } from 'vitest';
import { AutoClient, ClientError } from './client';
import { LoosePartsEditor } from './loose-parts-editor';
let editor: LoosePartsEditor;
let request: ReturnType<typeof vi.fn>;
let upload: ReturnType<typeof vi.fn>;
beforeEach(() => {
  TestBed.resetTestingModule();
  request = vi.fn().mockResolvedValue({ saved: 1 });
  upload = vi.fn();
  TestBed.configureTestingModule({
    imports: [LoosePartsEditor],
    providers: [
      {
        provide: AutoClient,
        useValue: { request, upload, config: signal({}) },
      },
    ],
  });
  editor = TestBed.createComponent(LoosePartsEditor).componentInstance;
});
const complete = () => {
  Object.assign(editor.vehicle, {
    make: 'Toyota',
    model: 'Yaris',
    year: 2018,
    engine: '1.5',
    version: 'Sport',
    transmission: 'Manual',
  });
  editor.vin = 'JH4KA8260MC000001';
  editor.rows[0].name = 'Alternador';
};
it('shares reference vehicle data between independent pieces without creating a donor', () => {
  complete();
  editor.mode = 'multiple';
  editor.addRow();
  editor.rows[1].name = 'Radiador';
  const parts = editor.payload(true);
  expect(parts).toHaveLength(2);
  expect(parts[0].id).not.toBe(parts[1].id);
  for (const part of parts)
    expect(part).toMatchObject({
      donorId: null,
      vin: 'JH4KA8260MC000001',
      vehicle: { make: 'Toyota', model: 'Yaris', year: 2018, engine: '1.5' },
    });
  expect(editor.totalUnits()).toBe(2);
});
it('applies common defaults without replacing personalized fields', () => {
  editor.setRow(editor.rows[0], 'price', 45000);
  editor.addRow();
  editor.setDefault('price', 35000);
  editor.setDefault('condition', 'con_detalles');
  expect(editor.rows.map((p) => p.price)).toEqual([45000, 35000]);
  expect(editor.rows.every((p) => p.condition === 'con_detalles')).toBe(true);
  editor.setDefault('availability', 'vendida');
  editor.setDefault('stock', 4);
  expect(editor.totalUnits()).toBe(0);
  editor.addRow();
  expect(editor.rows[2].stock).toBe(0);
});
it('duplicates piece data with a fresh identity and without photos', () => {
  complete();
  Object.assign(editor.rows[0], {
    price: 45000,
    stock: 3,
    photos: [{ id: 'photo', url: 'test' }],
  });
  editor.duplicate(editor.rows[0]);
  expect(editor.rows[1]).toMatchObject({
    name: 'Alternador',
    price: 45000,
    stock: 3,
    photos: [],
    revision: 0,
  });
  expect(editor.rows[1].id).not.toBe(editor.rows[0].id);
  expect(editor.totalUnits()).toBe(6);
});
it('validates every piece before writing and permits publishing without a price', async () => {
  complete();
  editor.addRow();
  await editor.save(true);
  expect(request).not.toHaveBeenCalled();
  editor.rows[1].name = 'Radiador';
  await editor.save(true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('/inventory/parts');
  expect(
    request.mock.calls[0][2].parts.every(
      (p: any) =>
        p.state === 'publicado' && p.price === null && p.donorId === null,
    ),
  ).toBe(true);
});
it('keeps incomplete work as a draft and validates damage descriptions for publication', async () => {
  editor.rows[0].condition = 'para_reparar';
  expect(editor.validate(true)).not.toBe('');
  await editor.save(false);
  expect(request.mock.calls[0][2].parts[0].state).toBe('borrador');
  complete();
  expect(editor.validate(true)).not.toBe('');
  editor.rows[0].description = 'Soporte dañado';
  expect(editor.validate(true)).toBe('');
});
it('retries a failed photo upload on the same draft and only publishes after every photo succeeds', async () => {
  complete();
  const row = editor.rows[0];
  const photo = {
    id: 'photo-id',
    file: new File(['image'], 'test.png', { type: 'image/png' }),
    url: 'blob:preview',
  };
  row.photos.push(photo);
  let revision = 0;
  request.mockImplementation(async (path: string) => {
    if (path === '/inventory') return { parts: [{ id: row.id, revision }] };
    revision++;
    return { saved: 1 };
  });
  upload
    .mockRejectedValueOnce(new ClientError('Sin conexión'))
    .mockResolvedValueOnce({
      thumbnail_url: 'https://example.test/photo',
      id: 'photo-id',
    });
  await editor.save(true);
  expect(editor.error()).toContain('Sin conexión');
  expect(row.revision).toBe(1);
  expect(
    request.mock.calls
      .filter((c) => c[0] === '/inventory/parts')
      .every((c) => c[2].parts[0].state === 'borrador'),
  ).toBe(true);
  await editor.save(true);
  const writes = request.mock.calls.filter((c) => c[0] === '/inventory/parts');
  expect(writes.at(-1)![2].parts[0]).toMatchObject({
    id: row.id,
    revision: 2,
    state: 'publicado',
  });
  expect(
    upload.mock.calls.every(
      (c) => c[0] === 'pieza' && c[1] === row.id && c[3] === 'photo-id',
    ),
  ).toBe(true);
});

it('offers the business catalog in the loose-parts editor', () => {
  editor.catalog = [
    { id: '1', kind: 'make', name: 'Marca local' },
    { id: '2', kind: 'model', name: 'Modelo local', make: 'Marca local' },
    { id: '3', kind: 'part', name: 'Pieza especial' },
  ];
  editor.vehicle.make = 'Marca local';
  expect(editor.makes()).toContain('Marca local');
  expect(editor.models()).toEqual(['Modelo local']);
  expect(editor.suggestions()).toContain('Pieza especial');
});

it('prevents a publication over the free quota but permits drafts and sold stock', async () => {
  complete();
  editor.sellerPlan = {
    id: 'gratis',
    name: 'Gratis',
    activeLimit: 50,
    activeCount: 50,
    monthlyClp: 0,
    available: true,
  };
  expect(editor.validate(true)).toContain('50 piezas sueltas activas');
  expect(editor.validate(false)).toBe('');
  Object.assign(editor.rows[0], { availability: 'vendida', stock: 0 });
  expect(editor.validate(true)).toBe('');
});

it('limits photo slots and rejects excess files for every seller plan', () => {
  for (const photoLimit of [1, 5, 10]) {
    editor.sellerPlan = {
      id: 'fixture', name: 'Plan', monthlyClp: 0, activeLimit: 50,
      activeCount: 0, available: true, photoLimit,
    };
    expect(editor.photoSlots).toHaveLength(photoLimit);
    const row = { photos: Array.from({ length: photoLimit }, () => ({})) };
    editor.choosePhoto(row, { target: { files: [new File([], 'a.jpg')] } } as unknown as Event);
    expect(row.photos).toHaveLength(photoLimit);
    expect(editor.error()).toContain('máximo de fotos');
  }
});
