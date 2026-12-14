import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { BusinessLocationInput, mapsUrl } from './business-location';

afterEach(() => {
  vi.restoreAllMocks();
  delete (navigator as any).geolocation;
  TestBed.resetTestingModule();
});
it('links to precise GPS first, falls back to an encoded address, and never mistakes a commune for an exact location', () => {
  expect(
    mapsUrl({
      location: { latitude: 0, longitude: 0 },
      address: 'Otra dirección',
    }),
  ).toContain('query=0%2C0');
  expect(mapsUrl({ address: 'Av. Uno 123' }, 'Maipú', 'Santiago')).toContain(
    encodeURIComponent('Av. Uno 123, Maipú, Santiago, Chile'),
  );
  expect(mapsUrl({}, 'Maipú', 'Santiago')).toBe('');
  expect(mapsUrl({ location: { latitude: 100, longitude: 0 } })).toBe('');
});
it('requests GPS only on click and emits a rounded point, then clears it', async () => {
  const getCurrentPosition = vi.fn();
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
  const fixture = TestBed.createComponent(BusinessLocationInput);
  fixture.detectChanges();
  const emit = vi.spyOn(fixture.componentInstance.locationChange, 'emit');
  expect(getCurrentPosition).not.toHaveBeenCalled();
  fixture.nativeElement.querySelector('button').click();
  expect(getCurrentPosition).toHaveBeenCalledOnce();
  getCurrentPosition.mock.calls[0][0]({
    coords: { latitude: -33.12345678, longitude: -70.12345678 },
  });
  fixture.detectChanges();
  expect(emit).toHaveBeenCalledWith({
    latitude: -33.123457,
    longitude: -70.123457,
  });
  expect(fixture.nativeElement.querySelector('a').href).toContain(
    'maps/search/',
  );
  fixture.componentInstance.clear();
  expect(emit).toHaveBeenLastCalledWith(null);
});
it('explains denied permission and leaves manual address available', () => {
  const getCurrentPosition = vi.fn((_success, error) => error({ code: 1 }));
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
  const fixture = TestBed.createComponent(BusinessLocationInput);
  fixture.detectChanges();
  fixture.nativeElement.querySelector('button').click();
  fixture.detectChanges();
  expect(
    fixture.nativeElement.querySelector('[role="alert"]').textContent,
  ).toContain('Puedes escribir la dirección');
  expect(fixture.componentInstance.locating()).toBe(false);
});
