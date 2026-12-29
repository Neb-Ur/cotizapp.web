import { PieceUsage } from './piece-usage';
import { A11yModule } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import {
  Component,
  ChangeDetectorRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoClient, ClientError, errorText, uid } from './client';
import { AsyncPage } from './shared';
import { InventorySelect } from './inventory-select';
import {
  SellerPlanUsage,
  remainingListings,
  listingLimitMessage,
  UpcomingAction,
} from './seller-plans';
import {
  CatalogEntry,
  conditionLabel,
  conditionConflict,
  inventoryOptions,
  pieceSuggestions,
  vehicleMakes,
  vehicleModels,
} from './piece-fields';

@Component({
  selector: 'app-loose-parts-editor',
  standalone: true,
  imports: [PieceUsage, CommonModule, FormsModule, A11yModule, InventorySelect, UpcomingAction],
  template: `<div class="editor-overlay">
    <section
      class="editor-dialog loose-editor"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loose-title"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
    >
      <div class="section-heading loose-heading">
        <div>
          <h2 id="loose-title">Agregar repuestos</h2>

          @if (sellerPlan; as plan) {
            <p class="muted">
              Plan {{ plan.name }} ·
              {{
                plan.activeLimit === null
                  ? 'Sin límite'
                  : remainingListings(plan) + ' cupos'
              }}
              disponibles.
            </p>
          }
        </div>
        <button
          type="button"
          class="text-link"
          [disabled]="busy()"
          (click)="close()"
        >
          Cerrar
        </button>
      </div>
      <div class="loose-modes" role="tablist" aria-label="Modalidad de carga">
        <button
          type="button"
          role="tab"
          id="loose-single"
          aria-controls="loose-panel"
          [attr.aria-selected]="mode === 'single'"
          [class.active]="mode === 'single'"
          [disabled]="busy() || rows.length > 1"
          (click)="mode = 'single'"
        >
          Una pieza
        </button>
        <button
          type="button"
          role="tab"
          id="loose-multiple"
          aria-controls="loose-panel"
          [attr.aria-selected]="mode === 'multiple'"
          [class.active]="mode === 'multiple'"
          [disabled]="busy()"
          (click)="mode = 'multiple'"
        >
          Varias piezas
        </button>
      </div>
      @if (mode === 'multiple' && rows.length > 1) {
        <p class="muted loose-mode-hint">
          Para volver a una pieza, conserva una sola fila.
        </p>
      }
      @if (error()) {
        <p id="loose-error" class="alert error" role="alert" tabindex="-1">
          {{ error() }}
        </p>
      }
      @if (progress()) {
        <p role="status">{{ progress() }}</p>
      }
      <form
        (ngSubmit)="save(true)"
        novalidate
        id="loose-panel"
        role="tabpanel"
        [attr.aria-labelledby]="
          mode === 'single' ? 'loose-single' : 'loose-multiple'
        "
      >
        <fieldset [disabled]="busy()">
          <section class="loose-card">
            <h3>
              <img src="/assets/icons/truck.svg" alt="" />Datos del vehículo
            </h3>
            @if (mode === 'multiple') {
              <p class="muted">
                Estos datos se aplican a todas las piezas de la carga.
              </p>
            }
            <div class="loose-grid">
              <label
                >Marca<app-inventory-select
                  label="Marca del vehículo"
                  [options]="makes()"
                  [(value)]="vehicle.make"
                  (valueChange)="vehicle.model = ''"
                  [disabled]="busy()"
              /></label>
              <label
                >Modelo<app-inventory-select
                  label="Modelo del vehículo"
                  [options]="models()"
                  [(value)]="vehicle.model"
                  [disabled]="busy()"
              /></label>
              <label
                >Año<input
                  name="looseYear"
                  aria-label="Año del vehículo"
                  type="number"
                  inputmode="numeric"
                  min="1886"
                  [max]="maxYear"
                  [(ngModel)]="vehicle.year"
              /></label>
              <label
                >VIN (opcional)<input
                  name="looseVin"
                  aria-label="VIN del vehículo"
                  maxlength="17"
                  [(ngModel)]="vin"
                  placeholder="Ingresar VIN"
              /></label>
            </div>
            <details class="loose-extra">
              <summary>
                Más datos del vehículo<img
                  src="/assets/icons/chevron-down.svg"
                  alt=""
                />
              </summary>
              <div class="loose-grid">
                <label
                  >Motor <small>Opcional</small
                  ><input
                    name="looseEngine"
                    maxlength="80"
                    [(ngModel)]="vehicle.engine"
                /></label>
                <label
                  >Versión <small>Opcional</small
                  ><input
                    name="looseVersion"
                    maxlength="100"
                    [(ngModel)]="vehicle.version"
                /></label>
                <label class="loose-full"
                  >Transmisión <small>Opcional</small
                  ><app-inventory-select
                    label="Transmisión"
                    [options]="transmissions"
                    [(value)]="vehicle.transmission"
                    [allowCustom]="false"
                    [disabled]="busy()"
                /></label>
              </div>
            </details>
          </section>
          @if (mode === 'multiple') {
            <details class="loose-card loose-common">
              <summary>
                <img
                  src="/assets/icons/adjustments-horizontal.svg"
                  alt=""
                /><span
                  ><strong>Configuración común</strong
                  ><small>Valores iniciales para las piezas</small></span
                ><img
                  class="loose-chevron"
                  src="/assets/icons/chevron-down.svg"
                  alt=""
                />
              </summary>
              <p class="muted">
                Se aplican a las piezas nuevas y a los campos que aún no hayas
                personalizado.
              </p>
              <div class="loose-grid">
                <label
                  >Precio unitario CLP<input
                    name="commonPrice"
                    type="number"
                    min="1"
                    [ngModel]="defaults.price"
                    (ngModelChange)="setDefault('price', $event)"
                    placeholder="Sin precio"
                /></label>
                <label
                  >Cantidad<input
                    name="commonStock"
                    type="number"
                    min="1"
                    max="99999"
                    [ngModel]="defaults.stock"
                    (ngModelChange)="setDefault('stock', $event)"
                /></label>
                <label
                  >Condición<app-inventory-select
                    label="Condición común"
                    [options]="conditions"
                    [labels]="conditionLabels"
                    [allowCustom]="false"
                    [value]="defaults.condition"
                    (valueChange)="setDefault('condition', $event)"
                    [disabled]="busy()"
                /></label>
                <label
                  >Disponibilidad<app-inventory-select
                    label="Disponibilidad común"
                    [options]="availabilities"
                    [labels]="availabilityLabels"
                    [allowCustom]="false"
                    [value]="defaults.availability"
                    (valueChange)="setDefault('availability', $event)"
                    [disabled]="busy()"
                /></label>
              </div>
            </details>
          }
          <div class="section-heading loose-list-heading">
            <h3>Piezas a publicar</h3>
            <span
              >{{ rows.length }}
              {{ rows.length === 1 ? 'pieza' : 'piezas' }}</span
            >
          </div>
          <div class="loose-list">
            @for (row of rows; track row.id; let index = $index) {
              <details
                class="loose-card loose-row"
                [open]="row.expanded"
                (toggle)="row.expanded = $any($event.target).open"
              >
                <summary>
                  <span class="loose-thumb">
                    @if (row.photos[0]) {
                      <img [src]="row.photos[0].url" alt="" />
                    } @else {
                      <img src="/assets/icons/camera.svg" alt="" />
                    }</span
                  ><span class="loose-row-name"
                    ><strong>{{ row.name || 'Nueva pieza' }}</strong
                    ><small
                      >{{
                        row.price
                          ? (row.price
                            | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                          : 'Sin precio'
                      }}
                      · {{ row.stock || 0 }} un.</small
                    ></span
                  ><img
                    class="loose-chevron"
                    src="/assets/icons/chevron-down.svg"
                    alt=""
                  />
                </summary>
                <div class="loose-row-body">
                  <label
                    >Nombre y posición de la pieza<app-inventory-select
                      [label]="'Nombre de la pieza ' + (index + 1)"
                      [options]="suggestions()"
                      [(value)]="row.name"
                      [disabled]="busy()"
                      placeholder="Escribe el nombre de la pieza"
                  /></label>
                  <div class="loose-grid">
                    <label
                      >Precio unitario CLP<input
                        [name]="row.id + 'price'"
                        [attr.aria-label]="'Precio de la pieza ' + (index + 1)"
                        type="number"
                        inputmode="numeric"
                        min="1"
                        max="2000000000"
                        [ngModel]="row.price"
                        (ngModelChange)="setRow(row, 'price', $event)"
                        placeholder="Sin precio"
                    /></label>
                    <label
                      >Cantidad<span class="loose-stepper"
                        ><button
                          type="button"
                          [disabled]="
                            busy() ||
                            row.stock <= 1 ||
                            row.availability === 'vendida'
                          "
                          [attr.aria-label]="
                            'Disminuir cantidad de la pieza ' + (index + 1)
                          "
                          (click)="setRow(row, 'stock', row.stock - 1)"
                        >
                          <img src="/assets/icons/minus.svg" alt="" /></button
                        ><input
                          [name]="row.id + 'stock'"
                          [attr.aria-label]="
                            'Cantidad de la pieza ' + (index + 1)
                          "
                          type="number"
                          inputmode="numeric"
                          min="1"
                          max="99999"
                          [ngModel]="row.stock"
                          (ngModelChange)="setRow(row, 'stock', $event)"
                          [disabled]="row.availability === 'vendida'" /><button
                          type="button"
                          [disabled]="
                            busy() ||
                            row.stock >= 99999 ||
                            row.availability === 'vendida'
                          "
                          [attr.aria-label]="
                            'Aumentar cantidad de la pieza ' + (index + 1)
                          "
                          (click)="setRow(row, 'stock', row.stock + 1)"
                        >
                          <img
                            src="/assets/icons/plus.svg"
                            alt=""
                          /></button></span
                    ></label>
                  </div>
                  @if (row.condition !== 'nuevo') {
                    <piece-usage [(usage)]="row.usage" [disabled]="busy()" />
                  }
                  <label
                    >Condición<app-inventory-select
                      [label]="'Condición de la pieza ' + (index + 1)"
                      [options]="conditions"
                      [labels]="conditionLabels"
                      [allowCustom]="false"
                      [value]="row.condition"
                      (valueChange)="setRow(row, 'condition', $event)"
                      [disabled]="busy()"
                  /></label>
                  <label
                    >Disponibilidad<app-inventory-select
                      [label]="'Disponibilidad de la pieza ' + (index + 1)"
                      [options]="availabilities"
                      [labels]="availabilityLabels"
                      [allowCustom]="false"
                      [value]="row.availability"
                      (valueChange)="setRow(row, 'availability', $event)"
                      [disabled]="busy()"
                  /></label>
                  <label
                    >Descripción y defectos conocidos<textarea
                      [name]="row.id + 'description'"
                      maxlength="1200"
                      [(ngModel)]="row.description"
                      placeholder="Describe el estado de esta pieza…"
                    ></textarea>
                  </label>
                  @if (conditionConflict(row)) {
                    <p class="field-error" role="status">Revisa la condición y la descripción. Indican estados distintos para la misma pieza.</p>
                  }
                  <p class="muted">
                    {{
                        needsDescription(row)
                        ? 'Describe los detalles o daños conocidos antes de publicar.'
                        : 'Si no indicas precio, se mostrará Consultar precio.'
                    }}
                  </p>
                  <span class="loose-photo-title"
                    >Fotos reales de la pieza</span
                  >
                  <div class="loose-photo-grid">
                    @for (slot of slotsFor(row); track slot) {
                      @let photo = row.photos[slot];
                      <div class="loose-photo-slot">
                        @if (photo) {
                          <img
                            class="loose-photo-image"
                            [src]="photo.url"
                            [alt]="
                              'Foto ' +
                              (slot + 1) +
                              ' de ' +
                              (row.name || 'la pieza')
                            "
                          /><button
                            type="button"
                            class="text-link"
                            [disabled]="busy()"
                            (click)="removePhoto(row, slot)"
                          >
                            Quitar foto {{ slot + 1 }}
                          </button>
                        } @else {
                          <label class="loose-file"
                            ><img
                              [src]="
                                slot === 0
                                  ? '/assets/icons/camera.svg'
                                  : '/assets/icons/plus.svg'
                              "
                              alt="" /><span>{{
                              slot === 0 ? 'Principal' : 'Foto ' + (slot + 1)
                            }}</span
                            ><input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              [attr.aria-label]="
                                'Foto ' +
                                (slot + 1) +
                                ' de la pieza ' +
                                (index + 1)
                              "
                              (change)="choosePhoto(row, $event)"
                          /></label>
                        }
                      </div>
                    }
                  </div>
                  <p class="muted">
                    {{row.photos.length}} fotos seleccionadas · {{sellerPlan?.id === 'fundador' ? 'Sin límite de plan.' : 'Disponibles: ' + (photoSlots.length - row.photos.length) + ' de ' + photoSlots.length + '.'}} Puedes
                    publicar sin fotografías. Se subirán al guardar.
                  </p>
                  @if (sellerPlan?.id === 'gratis') {
                    <upcoming-action label="Fotos adicionales" />
                  }
                  <div class="loose-row-actions">
                    <button
                      type="button"
                      class="text-link danger"
                      [disabled]="busy()"
                      (click)="removeRow(row)"
                    >
                      Eliminar</button
                    ><button
                      type="button"
                      class="button secondary"
                      [disabled]="busy() || rows.length >= 100"
                      (click)="duplicate(row)"
                    >
                      Duplicar</button
                    ><button
                      type="button"
                      class="button secondary"
                      (click)="row.expanded = false"
                    >
                      Listo
                    </button>
                  </div>
                </div>
              </details>
            }
          </div>
          @if (mode === 'multiple' || !rows.length) {
            <button
              type="button"
              class="button secondary full loose-add"
              [disabled]="busy() || rows.length >= 100"
              (click)="addRow()"
            >
              <img src="/assets/icons/plus.svg" alt="" />Agregar piezas
            </button>
          }
          <dl class="loose-card loose-summary">
            <div>
              <dt>Vehículo asociado</dt>
              <dd>{{ vehicleName() }}</dd>
            </div>
            <div>
              <dt>Total de publicaciones</dt>
              <dd>{{ rows.length }}</dd>
            </div>
            <div>
              <dt>Total de unidades</dt>
              <dd>{{ totalUnits() }}</dd>
            </div>
          </dl>
          <div class="loose-save">
            <button class="button full" [disabled]="!approved || busy() || !rows.length">
              {{
                busy()
                  ? 'Guardando…'
                  : 'Guardar y publicar ' +
                    rows.length +
                    (rows.length === 1 ? ' pieza' : ' piezas')
              }}</button><button
              type="button"
              class="button secondary full"
              [disabled]="busy() || !rows.length"
              (click)="save(false)"
            >
              {{ busy() ? 'Guardando…' : 'Guardar como borrador' }}</button
            ><button
              type="button"
              class="text-link"
              [disabled]="busy()"
              (click)="close()"
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  </div>`,
})
export class LoosePartsEditor extends AsyncPage implements OnDestroy {
  client = inject(AutoClient);
  private changeDetector = inject(ChangeDetectorRef);
  @Input() approved=false;
  @Input() catalog: CatalogEntry[] = [];
  @Input() sellerPlan?: SellerPlanUsage;
  remainingListings = remainingListings;
  @Output() saved = new EventEmitter<{ count: number; published: boolean }>();
  @Output() cancelled = new EventEmitter<void>();
  mode: 'single' | 'multiple' = 'single';
  vehicle: any = {
    make: '',
    model: '',
    year: null,
    engine: '',
    version: '',
    transmission: '',
  };
  vin = '';
  defaults: any = {
    price: null,
    stock: 1,
    condition: 'buen_estado',
    availability: 'disponible',
  };
  conditions = [
    'nuevo',
    'buen_estado',
    'en_desarme',
    'con_detalles',
    'para_reparar',
  ];
  conditionLabels = Object.fromEntries(
    this.conditions.map((v) => [v, conditionLabel(v)]),
  );
  availabilities = ['disponible', 'vendida'];
  availabilityLabels = { disponible: 'Disponible', vendida: 'Vendida' };
  transmissions = ['Manual', 'Automática', 'Mixta'];
  get photoSlots() {
    return Array.from(
      { length: this.sellerPlan?.photoLimit ?? 1 },
      (_, i) => i,
    );
  }
  slotsFor(row: any) {
    return this.sellerPlan?.id === 'fundador' ? Array.from({length:row.photos.length+1},(_,i)=>i) : this.photoSlots;
  }
  maxYear = new Date().getFullYear() + 1;
  progress = signal('');
  rows: any[] = [this.newRow()];
  private urls = new Set<string>();
  makes() {
    return vehicleMakes(inventoryOptions(this.client.config(), this.catalog));
  }
  models() {
    return vehicleModels(
      inventoryOptions(this.client.config(), this.catalog),
      this.vehicle.make,
    );
  }
  suggestions() {
    return pieceSuggestions(this.client.config(), this.catalog);
  }
  newRow() {
    return {
      id: uid(),
      revision: 0,
      name: '',
      description: '',
      ...this.defaults,
      stock: this.defaults.availability === 'vendida' ? 0 : this.defaults.stock,
      photos: [],
      changed: {},
      expanded: true,
    };
  }
  vehicleName() {
    return (
      [this.vehicle.make, this.vehicle.model, this.vehicle.year]
        .filter(Boolean)
        .join(' ') || 'Sin completar'
    );
  }
  totalUnits() {
    return this.rows.reduce(
      (total, row) => total + (Number.isInteger(row.stock) ? row.stock : 0),
      0,
    );
  }
  addRow() {
    if (this.rows.length >= 100 || this.busy()) return;
    this.rows.forEach((row) => (row.expanded = false));
    this.rows.push(this.newRow());
    this.mode = 'multiple';
  }
  duplicate(row: any) {
    if (this.rows.length >= 100 || this.busy()) return;
    const copy = {
      ...row,
      id: uid(),
      revision: 0,
      photos: [],
      changed: { ...row.changed },
      expanded: true,
    };
    this.rows.forEach((p) => (p.expanded = false));
    this.rows.splice(this.rows.indexOf(row) + 1, 0, copy);
    this.mode = 'multiple';
  }
  setRow(row: any, key: string, value: any) {
    row[key] = value;
    row.changed[key] = true;
    if (key === 'availability')
      row.stock =
        value === 'vendida'
          ? 0
          : Math.max(1, row.stock || this.defaults.stock || 1);
  }
  setDefault(key: string, value: any) {
    this.defaults[key] = value;
    for (const row of this.rows)
      if (!row.changed[key]) {
        row[key] =
          key === 'stock' && row.availability === 'vendida' ? 0 : value;
        if (key === 'availability')
          row.stock =
            value === 'vendida'
              ? 0
              : Math.max(1, row.stock || this.defaults.stock || 1);
      }
  }
  readonly conditionConflict = conditionConflict;
  needsDescription(row: any) {
    return !['nuevo', 'buen_estado'].includes(row.condition);
  }
  close() {
    if (this.busy()) return;
    if (
      (this.rows.some((row) => row.name || row.photos.length || row.revision) ||
        this.vehicle.make ||
        this.vehicle.model) &&
      !confirm('¿Cerrar sin guardar los cambios de esta carga?')
    )
      return;
    this.cancelled.emit();
  }
  releasePhotos(photos: any[]) {
    for (const photo of photos)
      if (this.urls.delete(photo.url)) URL.revokeObjectURL(photo.url);
  }
  async removeRow(row: any) {
    if (this.busy()) return;
    if (row.revision) {
      if (!confirm('¿Eliminar este borrador y sus fotos?')) return;
      await this.task(async () => {
        await this.client.request(
          '/inventory/parts/' + row.id,
          'DELETE',
          { revision: row.revision },
          true,
        );
        this.releasePhotos(row.photos);
        this.rows = this.rows.filter((p) => p !== row);
      });
    } else {
      this.releasePhotos(row.photos);
      this.rows = this.rows.filter((p) => p !== row);
    }
  }
  choosePhoto(row: any, event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    if (this.sellerPlan?.id !== 'fundador' && row.photos.length >= this.photoSlots.length) {
      this.error.set('Alcanzaste el máximo de fotos por pieza de tu plan.');
      return;
    }
    if (
      !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(
        file.type,
      ) ||
      file.size > 8 * 1024 * 1024
    ) {
      this.error.set('Usa una imagen JPG, PNG, WebP o AVIF de hasta 8 MB.');
      return;
    }
    this.error.set('');
    const url = URL.createObjectURL(file);
    this.urls.add(url);
    row.photos.push({ id: uid(), file, url });
  }
  async removePhoto(row: any, index: number) {
    const photo = row.photos[index];
    if (this.busy() || !photo) return;
    if (!photo.file)
      await this.task(async () => {
        await this.client.request(
          '/media/' + photo.id,
          'DELETE',
          undefined,
          true,
        );
        row.photos.splice(index, 1);
      });
    else {
      this.releasePhotos([photo]);
      row.photos.splice(index, 1);
    }
  }
  payload(publish: boolean) {
    return this.rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      name: row.name,
      price: row.price,
      stock: row.stock,
      condition: row.condition,
      usage: row.usage || '',
      availability: row.availability,
      description: row.description,
      donorId: null,
      vin: this.vin,
      vehicle: { ...this.vehicle },
      state: publish ? 'publicado' : 'borrador',
    }));
  }
  validate(publish: boolean) {
    if (!this.rows.length) return 'Agrega al menos una pieza.';
    if (
      publish &&
      this.sellerPlan &&
      this.rows.filter(
        (row) => row.availability === 'disponible' && row.stock > 0,
      ).length > remainingListings(this.sellerPlan)
    )
      return listingLimitMessage(this.sellerPlan);
    if (this.vin && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(this.vin.trim()))
      return 'El VIN debe tener 17 caracteres, sin I, O ni Q.';
    if (
      this.vehicle.year != null &&
      (!Number.isInteger(this.vehicle.year) ||
        this.vehicle.year < 1886 ||
        this.vehicle.year > this.maxYear)
    )
      return 'Indica un año válido.';
    if (
      publish &&
      (!this.vehicle.make.trim() ||
        !this.vehicle.model.trim() ||
        !this.vehicle.year)
    )
      return 'Completa la marca, el modelo y el año del vehículo.';
    const invalid = this.rows.find(
      (row) =>
        (publish &&
          (!row.name.trim() ||
            (this.needsDescription(row) && !row.description.trim()))) ||
        !this.conditions.includes(row.condition) ||
        (row.price != null &&
          (!Number.isInteger(row.price) ||
            row.price < 1 ||
            row.price > 2000000000)) ||
        !Number.isInteger(row.stock) ||
        row.stock < (row.availability === 'vendida' ? 0 : 1) ||
        row.stock > 99999,
    );
    if (invalid) {
      invalid.expanded = true;
      return 'Revisa las piezas: nombre, cantidad y precio válido si lo indicas. Describe los detalles o daños antes de publicar.';
    }
    return '';
  }
  async syncRevisions() {
    const inventory = await this.client.request(
      '/inventory',
      'GET',
      undefined,
      true,
    );
    for (const row of this.rows) {
      const saved = inventory.parts.find((p: any) => p.id === row.id);
      if (saved) row.revision = saved.revision;
    }
  }
  async save(publish: boolean) {
    if (this.busy()) return;
    const error = this.validate(publish);
    if (error) {
      this.error.set(error);
      this.changeDetector.detectChanges();
      const alert = document.getElementById('loose-error');
      alert?.focus();
      alert?.scrollIntoView?.({ block: 'center' });
      return;
    }
    await this.task(async () => {
      let staged = false;
      try {
        const uploads = this.rows.flatMap((row) =>
          row.photos
            .filter((p: any) => p.file)
            .map((photo: any) => ({ row, photo })),
        );
        if (uploads.length) {
          this.progress.set('Guardando las piezas y preparando las fotos…');
          await this.client.request(
            '/inventory/parts',
            'PUT',
            { parts: this.payload(false) },
            true,
          );
          staged = true;
          await this.syncRevisions();
          for (let i = 0; i < uploads.length; i++) {
            const { row, photo } = uploads[i];
            this.progress.set(`Subiendo foto ${i + 1} de ${uploads.length}…`);
            const media = await this.client.upload(
              'pieza',
              row.id,
              photo.file,
              photo.id,
            );
            this.releasePhotos([photo]);
            photo.file = null;
            photo.url = media.thumbnail_url || media.url;
          }
          if (publish)
            await this.client.request(
              '/inventory/parts',
              'PUT',
              { parts: this.payload(true) },
              true,
            );
        } else {
          this.progress.set('Guardando las piezas…');
          await this.client.request(
            '/inventory/parts',
            'PUT',
            { parts: this.payload(publish) },
            true,
          );
        }
        this.saved.emit({ count: this.rows.length, published: publish });
      } catch (error) {
        if (staged)
          throw new ClientError(
            'Las piezas ya se guardaron. Conserva esta carga para reintentar; si la publicación no se confirmó, revisa tu inventario. ' +
              errorText(error),
          );
        throw error;
      } finally {
        this.progress.set('');
      }
    });
  }
  ngOnDestroy() {
    for (const url of this.urls) URL.revokeObjectURL(url);
  }
}
