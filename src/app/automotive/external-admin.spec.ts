import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { it, expect, vi } from 'vitest';
import { AutoClient } from './client';
import { ExternalAdmin } from './external-admin';

for (const quick of [true, false]) {
  it(
    'resolves pasted URLs before reading a reviewed store, quick=' + quick,
    async () => {
      const url = 'https://shop.test/filtro';
      const shop = {
        id: '1',
        name: 'Shop',
        active: false,
        rights_status: 'pending',
      };
      const calls: string[] = [];
      const request = async (_: string, method: string, b: any) => {
        calls.push(b.action);
        if (b.action === 'list') return [shop];
        if (b.action === 'inventory') return [];
        if (b.action === 'resolveUrl') return { url, storeId: '1' };
        if (b.action === 'preview')
          return {
            url,
            name: 'Filtro',
            price: 5000,
            model: 'Yaris',
            images: [],
          };
        throw Error(b.action);
      };
      TestBed.configureTestingModule({
        imports: [ExternalAdmin],
        providers: [
          provideRouter([]),
          { provide: AutoClient, useValue: { request } },
        ],
      });
      const fixture = TestBed.createComponent(ExternalAdmin);
      fixture.componentRef.setInput('quick', quick);
      fixture.detectChanges();
      const page = fixture.componentInstance;
      const idle = async () => {
        await vi.waitFor(() => expect(page.busy()).toBe(false));
        fixture.detectChanges();
      };
      await idle();
      const paste = () => {
        const event = new Event('paste', { cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: () => url },
        });
        fixture.nativeElement
          .querySelector('input[type=url]')
          .dispatchEvent(event);
      };
      paste();
      await idle();
      expect(page.shop.id).toBe(shop.id);
      expect(calls).not.toContain('preview');
      shop.rights_status = 'authorized';
      paste();
      await idle();
      expect(page.draft.model).toBe('Yaris');
      expect(page.draft.price).toBe(5000);
      expect(calls.at(-1)).toBe('preview');
      expect(page.shop.active).toBe(false);
    },
  );
}
