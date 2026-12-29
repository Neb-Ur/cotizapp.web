import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule, NgForm } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { expect, it } from 'vitest';
import { AutoClient } from './client';
import { TerritoryFields } from './territory-fields';

@Component({
  imports: [FormsModule, TerritoryFields],
  template: '<form><territory-fields [model]="location" /></form>',
})
class RegistrationForm {
  location = { region: '', commune: '', city: '' };
}

it('requires a complete location and clears stale values when the region changes', async () => {
  const territories = [
    {
      region: 'La Araucanía',
      commune: 'Temuco',
      cities: ['Temuco', 'Labranza'],
    },
    { region: 'Los Lagos', commune: 'Puerto Montt', cities: ['Puerto Montt'] },
  ];
  TestBed.configureTestingModule({
    imports: [RegistrationForm],
    providers: [
      { provide: AutoClient, useValue: { config: () => ({ territories }) } },
    ],
  });
  const fixture = TestBed.createComponent(RegistrationForm);
  fixture.detectChanges();
  await fixture.whenStable();
  const form = fixture.debugElement
    .query(By.directive(NgForm))
    .injector.get(NgForm);
  const [region, city, commune] = fixture.nativeElement.querySelectorAll('select');

  async function enter(
    field: HTMLSelectElement | HTMLInputElement,
    value: string,
  ) {
    field.value = value;
    field.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
  }
  expect(form.valid).toBe(false);
  expect(commune.disabled).toBe(true);
  await enter(region, 'La Araucanía');
  expect(commune.disabled).toBe(true);
  await enter(city, 'Labranza');
  expect(commune.options.length).toBe(2);
  await enter(commune, 'Temuco');
  expect(form.valid).toBe(true);
  expect(form.value).toEqual({
    region: 'La Araucanía',
    commune: 'Temuco',
    city: 'Labranza',
  });
  await enter(region, 'Los Lagos');
  expect(form.valid).toBe(false);
  expect(commune.value).toBe('');
  expect(city.value).toBe('');
});
