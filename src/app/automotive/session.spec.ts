import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { signOut } from 'firebase/auth';
import { AutoClient } from './client';

vi.mock('firebase/app', () => ({
  getApps: () => [{}],
  getApp: () => ({}),
}));
vi.mock('firebase/auth', () => ({
  initializeAuth: () => ({}),
  browserLocalPersistence: {},
  browserSessionPersistence: {},
  indexedDBLocalPersistence: {},
  onAuthStateChanged: (_auth: unknown, notify: (user: { uid: string }) => void) => notify({ uid: 'seller' }),
  signOut: vi.fn(),
  setPersistence: vi.fn(),
  signInWithEmailAndPassword: vi.fn(async () => ({user: {uid: 'seller'}})),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.removeItem('trovio.auto.activity.seller');
});

it('restores an idle session and keeps it until manual logout', async () => {
  vi.useFakeTimers();
  const day = 24 * 60 * 60 * 1000;
  localStorage.setItem('trovio.auto.activity.seller', String(Date.now() - day));
  vi.spyOn(AutoClient.prototype, 'refreshProfile').mockResolvedValue(undefined);
  const client = TestBed.inject(AutoClient);
  await client.ready();
  expect(client.user()?.uid).toBe('seller');
  await vi.advanceTimersByTimeAsync(day);
  expect(signOut).not.toHaveBeenCalled();
  expect(client.user()?.uid).toBe('seller');
  expect(client.sessionNotice()).toBe('');
  await client.login('seller@example.test', 'simulated', false);
  expect(client.sessionNotice()).toBe('Iniciaste sesión.');
  await client.logout();
  expect(client.sessionNotice()).toBe('Sesión cerrada.');
  await vi.advanceTimersByTimeAsync(4000);
  expect(client.sessionNotice()).toBe('');
  expect(signOut).toHaveBeenCalledOnce();
  expect(client.user()).toBeNull();
});
