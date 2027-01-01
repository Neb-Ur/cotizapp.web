import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { StoreSeal } from './store-trust';

it('renders the founder and verification states independently, including revocation', () => {
  TestBed.configureTestingModule({ imports: [StoreSeal] });
  const fixture = TestBed.createComponent(StoreSeal);
  const root = fixture.nativeElement as HTMLElement;
  fixture.componentRef.setInput('criteria', true);
  fixture.componentRef.setInput('date', '2026-12-21T12:00:00Z');
  fixture.componentRef.setInput('compact', true);

  for (const [founder, verified] of [[false, false], [true, false], [true, true], [false, true], [false, false]]) {
    fixture.componentRef.setInput('founder', founder);
    fixture.componentRef.setInput('verified', verified);
    fixture.detectChanges();
    expect(root.querySelectorAll('.founder-seal').length).toBe(founder ? 1 : 0);
    if (founder) {
      expect(root.querySelector('.founder-seal')?.textContent?.trim()).toBe('Negocio fundador');
      expect(root.querySelector('.founder-seal svg')?.getAttribute('aria-hidden')).toBe('true');
    }
    expect(root.querySelector('.verified-seal')?.textContent?.trim()).toBe(verified ? 'Negocio verificado' : 'Sin verificar');
    expect(root.querySelector('.verified-seal')?.classList.contains('unverified')).toBe(!verified);
    expect(root.querySelectorAll('.scope').length).toBe(verified ? 1 : 0);
    if (verified) {
      expect(root.querySelector('.scope')?.textContent).toContain('Trovio no garantiza la pieza ni la compra.');
      expect(root.querySelector('.scope')?.textContent).toContain('21/12/2026');
      expect(root.querySelector('.scope a')?.getAttribute('href')).toBe('/ayuda#verificacion');
    }
  }
});

it('identifies external offers without a Trovio verification judgement', () => {
  TestBed.configureTestingModule({imports:[StoreSeal]});
  const fixture=TestBed.createComponent(StoreSeal);
  fixture.componentRef.setInput('external',true);
  fixture.componentRef.setInput('verified',false);
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent.trim()).toBe('Tienda indexada');
});
