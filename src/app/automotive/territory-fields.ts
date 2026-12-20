import { Component, Input, inject } from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';
import { AutoClient } from './client';

interface Territory {
  region: string;
  commune: string;
  cities: string[];
}
let sequence = 0;

@Component({
  selector: 'territory-fields',
  standalone: true,
  imports: [FormsModule],
  viewProviders: [
    {
      provide: ControlContainer,
      useFactory: () => inject(NgForm, { optional: true, skipSelf: true }),
    },
  ],
  styles: [
    `
      :host {
        display: contents;
      }
      label {
        min-width: 0;
        flex: 1 1 160px;
      }
      select,
      input {
        width: 100%;
        min-width: 0;
        max-width: 100%;
        text-overflow: ellipsis;
      }
    `,
  ],
  template: `
    <label
      >Región<select
        [name]="profile ? 'profileRegion' : 'region'"
        [attr.name]="profile ? 'profileRegion' : 'region'"
        autocomplete="address-level1"
        [required]="!filter"
        [ngModel]="model.region || ''"
        (ngModelChange)="changeRegion($event)"
      >
        <option value="">
          {{ filter ? 'Todas las regiones' : 'Selecciona una región' }}
        </option>
        @for (name of regions(); track name) {
          <option [value]="name">{{ name }}</option>
        }
      </select></label
    >
    <label
      >Comuna<select
        [name]="profile ? 'profileCommune' : 'commune'"
        [attr.name]="profile ? 'profileCommune' : 'commune'"
        [required]="!filter"
        [disabled]="!filter && !model.region"
        [ngModel]="model.commune || ''"
        (ngModelChange)="changeCommune($event)"
      >
        <option value="">
          {{ filter ? 'Todas las comunas' : 'Selecciona una comuna' }}
        </option>
        @for (name of communes(); track name) {
          <option [value]="name">{{ name }}</option>
        }
      </select></label
    >
    <label
      >Ciudad<input
        [name]="profile ? 'profileCity' : 'city'"
        [attr.name]="profile ? 'profileCity' : 'city'"
        autocomplete="address-level2"
        [required]="!filter"
        [minlength]="filter ? 0 : 2"
        maxlength="100"
        [attr.list]="listId"
        [placeholder]="
          filter ? 'Todas las ciudades' : 'Escribe o elige tu ciudad'
        "
        [(ngModel)]="model.city"
    /></label>
    <datalist [id]="listId">
      @for (name of cities(); track name) {
        <option [value]="name"></option>
      }
    </datalist>
  `,
})
export class TerritoryFields {
  @Input({ required: true }) model!: {
    region?: string;
    commune?: string;
    city?: string;
  };
  @Input() filter = false;
  @Input() profile = false;
  readonly listId = 'city-options-' + ++sequence;
  private client = inject(AutoClient);
  private get rows(): Territory[] {
    return this.client.config()?.territories ?? [];
  }
  regions() {
    return [...new Set(this.rows.map((row) => row.region))];
  }
  communes() {
    return this.rows
      .filter((row) => !this.model.region || row.region === this.model.region)
      .map((row) => row.commune)
      .sort((a, b) => a.localeCompare(b, 'es'));
  }
  cities() {
    const options = this.rows
      .filter((row) =>
        this.model.commune
          ? row.commune === this.model.commune
          : row.region === this.model.region,
      )
      .flatMap((row) => row.cities);
    if (this.model.region === 'Metropolitana de Santiago')
      options.unshift('Santiago');
    return [...new Set(options)];
  }
  changeRegion(region: string) {
    this.model.region = region;
    this.model.commune = '';
    this.model.city = '';
  }
  changeCommune(commune: string) {
    this.model.commune = commune;
    const row = this.rows.find((r) => r.commune === commune);
    if (!row) {
      this.model.city = '';
      return;
    }
    this.model.region = row.region;
    if (this.filter) {
      this.model.city = '';
      return;
    }
    // A suggestion is editable, including when the town differs from the commune.
    this.model.city =
      row.cities.find((n) => n === commune) ??
      (row.cities.length === 1 ? row.cities[0] : '');
  }
}
