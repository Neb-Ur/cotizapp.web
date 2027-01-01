import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { AutoClient } from './client';
import { ReviewPanel } from './review-panel';

it('requires confirmation, seven checks for approval, and a rejection reason without offering corrections', async () => {
  const r = {
    storeId: 'local',
    id: 'demo',
    identity: { name: 'Local de prueba', commune: 'Ñuñoa' },
    profile: {},
    code: 'TRV-123456',
    method: 'video',
    status: 'avisado',
  };
  const request = vi.fn(async (path: string, method: string, body?: any) => {
    if (path.includes('profile-images')) return [];
    if (method === 'POST') {
      r.status = body.action;
      return { saved: true };
    }
    return { items: [r], counts: { [r.status]: 1 }, total: 1 };
  });
  TestBed.configureTestingModule({
    imports: [ReviewPanel],
    providers: [{ provide: AutoClient, useValue: { request } }],
  });
  const fixture = TestBed.createComponent(ReviewPanel);
  const root = fixture.nativeElement as HTMLElement;
  const panel = fixture.componentInstance;
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const button = (label: string) =>
    Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent.includes(label),
    )!;
  await settle();
  panel.search = 'nunoa';
  await settle();
  button('Local de prueba').click();
  await settle();
  expect(button('Confirmar recepción').disabled).toBe(true);
  panel.code = r.code;
  panel.received = '2026-12-21T10:04:05';
  panel.sender = true;
  await settle();
  button('Confirmar recepción').click();
  await settle();
  expect(r.status).toBe('revision');
  button('Local de prueba').click();
  await settle();
  expect(button('Solicitar correcciones')).toBeUndefined();
  expect(root.querySelector('option[value="corregir"]')).toBeNull();
  expect(button('Rechazar verificación').disabled).toBe(true);
  panel.reason = 'Falta una referencia de la ubicación';
  await settle();
  expect(button('Rechazar verificación').disabled).toBe(false);
  expect(button('Solicitar correcciones')).toBeUndefined();
  const checks = root.querySelectorAll<HTMLInputElement>(
    'input[type=checkbox]',
  );
  expect(checks.length).toBe(7);
  for (const box of Array.from(checks)) {
    expect(button('Aprobar negocio').disabled).toBe(true);
    box.click();
    await settle();
  }
  button('Aprobar negocio').click();
  await settle();
  expect(r.status).toBe('verificado');
  expect(root.textContent).toContain('Solicitud actualizada');
});
