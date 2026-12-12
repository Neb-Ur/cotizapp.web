import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AutoClient } from './client';
import { AsyncPage } from './shared';
import { RequestActivity } from './request-activity';
import { RequestFeedback } from './request-feedback';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
let activity: RequestActivity;
let client: AutoClient;
beforeEach(() => {
  TestBed.resetTestingModule();
  activity = TestBed.inject(RequestActivity);
  client = Object.assign(Object.create(AutoClient.prototype), {
    activity,
    user: signal(null),
    profile: signal(null),
    ready: vi.fn().mockResolvedValue(undefined),
  });
});
afterEach(() => vi.unstubAllGlobals());
it('keeps the indicator active until every simultaneous operation ends and prioritizes writes', async () => {
  const read = deferred<number>(),
    write = deferred<number>();
  const a = activity.run('Cargando información…', () => read.promise, 1);
  const b = activity.run('Guardando cambios…', () => write.promise, 3);
  expect(activity.pending()).toBe(true);
  expect(activity.message()).toBe('Guardando cambios…');
  write.resolve(2);
  await b;
  expect(activity.pending()).toBe(true);
  expect(activity.message()).toBe('Cargando información…');
  read.resolve(1);
  await a;
  expect(activity.pending()).toBe(false);
});
it('tracks a request through response parsing instead of stopping at the first response bytes', async () => {
  const body = deferred<any>();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => body.promise }),
  );
  const saving = client.request('/inventory/parts', 'PUT', { parts: [] });
  await Promise.resolve();
  expect(activity.pending()).toBe(true);
  expect(activity.message()).toBe('Guardando cambios…');
  body.resolve({ ok: true, data: { saved: 1 } });
  await expect(saving).resolves.toEqual({ saved: 1 });
  expect(activity.pending()).toBe(false);
});
it('clears loading on network, HTTP and invalid JSON errors', async () => {
  const responses = [
    () => Promise.reject(new Error('offline')),
    () =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: async () => ({
          ok: false,
          error: { message: 'Error de prueba' },
        }),
      }),
    () =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('invalid json');
        },
      }),
  ];
  for (const response of responses) {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response));
    await expect(
      client.request('/inventory/parts', 'PUT', {}),
    ).rejects.toThrow();
    expect(activity.pending()).toBe(false);
  }
});
it('shows deletion feedback and releases it on authentication failure', async () => {
  Object.assign(client, {
    user: signal({
      getIdToken: () => Promise.reject(new Error('auth failed')),
    }),
  });
  const deleting = client.request('/inventory/parts/id', 'DELETE', {}, true);
  expect(activity.message()).toBe('Eliminando…');
  await expect(deleting).rejects.toThrow();
  expect(activity.pending()).toBe(false);
});
it('shows photo upload feedback while the actual upload is pending', async () => {
  const response = deferred<any>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(response.promise));
  Object.assign(client, {
    user: signal({ getIdToken: async () => 'local-test-token' }),
  });
  const uploading = client.upload(
    'pieza',
    'local-part',
    new File(['image'], 'photo.png', { type: 'image/png' }),
    '11111111-1111-4111-8111-111111111111',
  );
  expect(activity.pending()).toBe(true);
  expect(activity.message()).toBe('Subiendo foto…');
  response.resolve({
    ok: true,
    json: async () => ({ data: { id: 'local-photo' } }),
  });
  await uploading;
  expect(activity.pending()).toBe(false);
});
it('keeps feedback across a complete page task and never gets stuck after an error', async () => {
  const page = TestBed.runInInjectionContext(() => new AsyncPage());
  const gate = deferred<void>();
  const action = page.task(async () => {
    await gate.promise;
    throw new Error('failure');
  });
  expect(activity.pending()).toBe(true);
  expect(page.busy()).toBe(true);
  gate.resolve();
  await action;
  expect(activity.pending()).toBe(false);
  expect(page.busy()).toBe(false);
  expect(page.error()).not.toBe('');
});
it('renders an accessible loading message and removes it when all work has finished', () => {
  const fixture = TestBed.createComponent(RequestFeedback);
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('[role=status]')).toBeNull();
  const finish = activity.begin('Guardando cambios…', 3);
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Guardando cambios…');
  expect(
    fixture.nativeElement
      .querySelector('.request-spinner')
      .getAttribute('aria-hidden'),
  ).toBe('true');
  finish();
  finish();
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('[role=status]')).toBeNull();
});
