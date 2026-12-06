import {
  conditionLabel,
  publicationLabel,
  storeStatusLabel,
  availabilityLabel,
  vehicleMakes,
  vehicleModels,
} from './piece-fields';
import { A11yModule } from '@angular/cdk/a11y';
import { Component, inject, signal, OnInit, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AutoClient, uid, ClientError } from './client';
import { AsyncPage } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, A11yModule],
  template: `<section class="container section">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Tu negocio en Trovio</span>
        <h1>{{ data()?.store.name || 'Mi inventario' }}</h1>
        @if (data()) {
          <span class="pill">{{ statusLabel(data().store.status) }}</span>
        }
      </div>
      <div class="actions">
        <button class="button" (click)="openDonor()">+ Agregar auto</button
        ><button class="button secondary" (click)="openPart()">
          + Agregar pieza suelta
        </button>
      </div>
    </div>
    <nav class="tabs" aria-label="Secciones del negocio">
      <a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'inventory' }"
        [class.active]="tab === 'inventory'"
        >Inventario</a
      ><a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'inbox' }"
        [class.active]="tab === 'inbox'"
        >Cotizaciones recibidas</a
      ><a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'profile' }"
        [class.active]="tab === 'profile'"
        >Mi negocio</a
      ><a routerLink="/ayuda">Ayuda</a>
    </nav>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (busy()) {
      <p role="status">Guardando o cargando datos…</p>
    }
    @if (data(); as d) {
      @if (d.store.status === 'pendiente_activacion') {
        <p class="alert">
          Verifica el correo de tu cuenta para activar y publicar tu negocio.
          <a routerLink="/contacto">Contacta a Trovio</a>.
        </p>
      }
      @if (d.store.status === 'suspendido') {
        <p class="alert error">
          El negocio fue bloqueado por administración. Puedes consultar tu
          inventario y
          <a routerLink="/contacto">contactar a soporte</a>; las publicaciones y
          respuestas están suspendidas.
        </p>
      }
      @if (tab === 'inventory') {
        <label class="inventory-search"
          >Buscar en mi inventario<input
            type="search"
            [(ngModel)]="query"
            placeholder="Pieza, referencia, código o vehículo"
        /></label>
        <div class="section-heading">
          <h2>Autos donantes</h2>
          <span>{{ d.donors.length }} registrados</span>
        </div>
        <div class="card-grid">
          @for (auto of filteredDonors(); track auto.id) {
            <article class="donor-card">
              <span class="pill muted">{{ auto.state }}</span>
              <h3>
                {{ auto.make || 'Auto sin marca' }} {{ auto.model }}
                {{ auto.year }}
              </h3>
              <p>{{ auto.internal_code }} · {{ auto.engine }}</p>
              <p>{{ piecesFor(auto.id) }} piezas registradas</p>
              <div class="actions">
                <button class="button secondary" (click)="openDonor(auto)">
                  Editar auto</button
                ><button class="button" (click)="openBatch(auto)">
                  Cargar piezas
                </button>
              </div>
            </article>
          } @empty {
            <div class="empty">
              <h3>Registra el primer auto</h3>
              <p>Sus datos se copiarán como origen al agregar sus piezas.</p>
              <button class="button secondary" (click)="openDonor()">
                Agregar auto donante
              </button>
            </div>
          }
        </div>
        <div class="section-heading space-top">
          <h2>Piezas de mi negocio</h2>
        </div>
        <div class="inventory-list">
          @for (p of filteredParts(); track p.id) {
            <article class="inventory-row">
              <div>
                <h3>{{ p.name || 'Borrador sin nombre' }}</h3>
                <p>
                  {{ p.details.internalCode }} · {{ p.part_number }} ·
                  {{ p.vehicle_make }} {{ p.vehicle_model }}
                  {{ p.vehicle_year }}
                </p>
                <span class="pill muted"
                  >{{ publication(p.state) }} · {{ condition(p.condition) }} ·
                  {{ availability(p.availability) }}</span
                >
                <p>
                  {{
                    p.price
                      ? (p.price | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                      : 'A cotizar'
                  }}
                </p>
              </div>
              <div class="actions">
                <button
                  class="button secondary"
                  [disabled]="busy()"
                  (click)="openPart(p)"
                >
                  Editar</button
                ><button
                  class="text-link"
                  [disabled]="busy()"
                  (click)="
                    quick(p, p.state === 'publicado' ? 'pausado' : 'publicado')
                  "
                >
                  {{ p.state === 'publicado' ? 'Pausar' : 'Publicar' }}</button
                ><button
                  class="text-link"
                  [disabled]="busy() || p.availability === 'vendida'"
                  (click)="sold(p)"
                >
                  Marcar vendida</button
                ><button
                  class="text-link"
                  [disabled]="busy()"
                  (click)="duplicate(p)"
                >
                  Duplicar
                </button>
              </div>
            </article>
          } @empty {
            <p class="empty">
              Agrega una pieza suelta o carga varias desde un auto donante.
            </p>
          }
        </div>
      } @else if (tab === 'inbox') {
        <h2>Consultas recibidas</h2>
        <div class="request-list">
          @for (r of inbox(); track r.id) {
            <a
              class="panel request-row"
              [routerLink]="['/mi-negocio/cotizaciones', r.id]"
              ><div>
                <span class="pill">{{ r.state }} · {{ r.quote_state }}</span>
                <h3>
                  {{ r.vehicle.make }} {{ r.vehicle.model }}
                  {{ r.vehicle.year || '' }}
                </h3>
                <p>{{ r.quote_created_at | date: 'dd/MM/yyyy HH:mm' }}</p>
              </div>
              <span>Ver y responder →</span></a
            >
          } @empty {
            <p class="empty">
              Aquí aparecerán las solicitudes dirigidas a tu negocio.
            </p>
          }
        </div>
      } @else {
        <form class="panel narrow" (ngSubmit)="saveProfile()">
          <h2>Contacto y operación</h2>
          @if (d.store.private.responsibleRut) {
            <p class="muted">
              Datos privados del responsable:
              {{ d.store.private.responsibleName }} · RUT
              {{ d.store.private.responsibleRut }}. Solo tu negocio y
              administración pueden verlos.
            </p>
          }
          <p>✓ Correo verificado · {{ d.store.commune }}</p>
          <label
            >Teléfono comercial<input
              name="profilePhone"
              type="tel"
              [(ngModel)]="profile.phone"
          /></label>
          <p class="muted">
            Los cambios de número requieren verificación de Trovio antes de
            publicarse.
          </p>
          @if (d.store.private.pendingPhone) {
            <p class="alert">
              Nuevo número pendiente de revisión:
              {{ d.store.private.pendingPhone }}
            </p>
          }
          <label
            >Horario<input
              name="hours"
              maxlength="300"
              [(ngModel)]="profile.hours" /></label
          ><label
            >Modalidad de retiro<input
              name="pickup"
              maxlength="400"
              [(ngModel)]="profile.pickup" /></label
          ><label
            >Marcas atendidas <small>Separadas por coma</small
            ><input name="brands" [(ngModel)]="brands" /></label
          ><label
            >Publicación del negocio<select
              name="status"
              [(ngModel)]="profile.status"
            >
              <option value="activo">Activa</option>
              <option value="pausado">Pausada temporalmente</option>
            </select></label
          ><button
            class="button"
            [disabled]="busy() || data()?.store.status === 'suspendido'"
          >
            Guardar datos del negocio
          </button>
          <p>
            Para cambiar responsable o domicilio,
            <a routerLink="/contacto">contacta a Trovio</a>.
          </p>
        </form>
      }
    }
    @if (donorDraft; as auto) {
      <div class="editor-overlay">
        <section
          class="editor-dialog"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="donor-title"
        >
          <div class="section-heading">
            <h2 id="donor-title">
              {{
                auto.revision ? 'Editar auto donante' : 'Agregar auto donante'
              }}
            </h2>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          @if (notice()) {
            <p role="status" class="alert success">{{ notice() }}</p>
          }
          <form (ngSubmit)="saveDonor()">
            <fieldset
              [disabled]="busy() || data()?.store.status === 'suspendido'"
            >
              <div class="form-grid">
                <label
                  >Marca<input
                    name="make"
                    list="inventory-makes"
                    (ngModelChange)="auto.model = ''"
                    maxlength="80"
                    [(ngModel)]="auto.make" /></label
                ><label
                  >Modelo<input
                    name="model"
                    list="donor-models"
                    maxlength="80"
                    [(ngModel)]="auto.model" /></label
                ><label
                  >Año<input
                    name="year"
                    type="number"
                    min="1886"
                    [max]="maxYear"
                    [(ngModel)]="auto.year" /></label
                ><label
                  >Motor <small>Opcional</small
                  ><input
                    name="engine"
                    maxlength="80"
                    [(ngModel)]="auto.engine" /></label
                ><label
                  >Versión<input
                    name="version"
                    maxlength="100"
                    [(ngModel)]="auto.version" /></label
                ><label
                  >Transmisión<input
                    name="transmission"
                    maxlength="80"
                    [(ngModel)]="auto.transmission" /></label
                ><label
                  >Código interno<input
                    name="internalCode"
                    maxlength="80"
                    [(ngModel)]="auto.internalCode"
                    placeholder="Se genera automáticamente" /></label
                ><label
                  >Publicación<select
                    name="donorState"
                    [(ngModel)]="auto.state"
                  >
                    <option value="borrador">Guardar borrador</option>
                    <option value="publicado">
                      Publicar: piezas por consultar
                    </option>
                    <option value="archivado">Archivar auto</option>
                  </select></label
                ><label class="span-2"
                  >Observaciones<textarea
                    name="notes"
                    maxlength="1000"
                    [(ngModel)]="auto.notes"
                  ></textarea>
                </label>
              </div>
              @if (auto.state === 'archivado') {
                <label class="check"
                  ><input
                    name="archiveParts"
                    type="checkbox"
                    [(ngModel)]="auto.archiveParts"
                  />Retirar también las publicaciones de sus piezas</label
                >
                <p class="muted">
                  Si quedan piezas extraídas disponibles, puedes conservar sus
                  publicaciones.
                </p>
              }
              <div class="photos">
                @for (photo of auto.media || []; track photo.id) {
                  <div>
                    <img
                      [src]="photo.thumbnail_url"
                      alt="Foto real del auto"
                    /><button
                      type="button"
                      class="text-link"
                      (click)="removePhoto(photo.id, 'auto')"
                    >
                      Quitar
                    </button>
                  </div>
                }
              </div>
              <label class="file-label"
                >Tomar o agregar una foto real del auto
                <small>Hasta tres · JPG, PNG, WebP o AVIF</small
                ><input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  (change)="photo('auto', $event)" /></label
              ><button class="button full" [disabled]="busy()">
                Guardar auto
              </button>
              @if (auto.revision) {
                <button
                  class="button secondary full"
                  type="button"
                  (click)="batchFromDraft()"
                >
                  Continuar y cargar sus piezas
                </button>
              }
            </fieldset>
          </form>
        </section>
      </div>
    }
    @if (partDraft; as p) {
      <div class="editor-overlay">
        <section
          class="editor-dialog"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="part-title"
        >
          <div class="section-heading">
            <h2 id="part-title">
              {{ p.revision ? 'Editar pieza' : 'Agregar pieza' }}
            </h2>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          @if (notice()) {
            <p role="status" class="alert success">{{ notice() }}</p>
          }
          <form (ngSubmit)="savePart()">
            <fieldset
              [disabled]="busy() || data()?.store.status === 'suspendido'"
            >
              <div class="form-grid">
                <label class="span-2"
                  >Nombre de la pieza<input
                    name="partName"
                    list="piece-suggestions"
                    maxlength="120"
                    [(ngModel)]="p.name" /></label
                ><label
                  >Auto de origen <small>Opcional</small
                  ><select
                    name="donorId"
                    [(ngModel)]="p.donorId"
                    (ngModelChange)="changeDonor()"
                  >
                    <option [ngValue]="null">
                      Pieza suelta, sin auto donante
                    </option>
                    @for (d of data()?.donors || []; track d.id) {
                      <option [value]="d.id">
                        {{ d.make }} {{ d.model }} {{ d.year }} ·
                        {{ d.internal_code }}
                      </option>
                    }
                  </select></label
                >
                @if (!p.donorId) {
                  <label
                    >Marca del vehículo<input
                      name="vehicleMake"
                      list="inventory-makes"
                      maxlength="80"
                      [(ngModel)]="p.vehicle.make"
                      (ngModelChange)="p.vehicle.model = ''"
                  /></label>
                  <label
                    >Modelo del vehículo<input
                      name="vehicleModel"
                      list="piece-models"
                      maxlength="80"
                      [(ngModel)]="p.vehicle.model"
                  /></label>
                  <label
                    >Año del vehículo<input
                      name="vehicleYear"
                      type="number"
                      min="1886"
                      [max]="maxYear"
                      [(ngModel)]="p.vehicle.year"
                  /></label>
                } @else {
                  <p>
                    Vehículo: {{ donorName(p.donorId) }}. Se completa desde el
                    auto donante.
                  </p>
                }
                <label
                  >Condición<select name="condition" [(ngModel)]="p.condition">
                    <option value="nuevo">Nuevo</option>
                    <option value="buen_estado">Buen estado</option>
                    <option value="en_desarme">En desarme</option>
                    <option value="con_detalles">Con detalles</option>
                    <option value="para_reparar">
                      Para reparar o repuestos
                    </option>
                  </select></label
                ><label
                  >Precio final por unidad en CLP<input
                    name="price"
                    type="number"
                    min="1"
                    max="2000000000"
                    [(ngModel)]="p.price"
                    placeholder="Vacío: A cotizar" /></label
                ><label
                  >Disponibilidad<select
                    name="availability"
                    [(ngModel)]="p.availability"
                  >
                    <option value="disponible">Disponible</option>
                    <option value="vendida">Vendida</option>
                  </select></label
                ><label
                  >Plazo de desmontaje o entrega<input
                    name="leadTime"
                    maxlength="120"
                    [(ngModel)]="p.leadTime" /></label
                ><label
                  >Referencia OEM o código<input
                    name="partNumber"
                    maxlength="80"
                    [(ngModel)]="p.partNumber" /></label
                ><label
                  >Estado de publicación<select
                    name="partState"
                    [(ngModel)]="p.state"
                  >
                    <option value="borrador">Borrador</option>
                    <option value="publicado">Publicada</option>
                    <option value="pausado">Pausada</option>
                    <option value="archivado">Archivada</option>
                  </select></label
                ><label class="span-2"
                  >Descripción y defectos conocidos<textarea
                    name="description"
                    maxlength="1200"
                    [(ngModel)]="p.description"
                  ></textarea>
                </label>
              </div>
              <p class="muted">
                Una publicación corresponde a una pieza física. Si tienes otra
                con distinto estado, publícala por separado. Marca y modelo
                tienen sugerencias; puedes escribir uno que falte.
              </p>
              <p class="muted">
                Buen estado: sin daños conocidos que afecten su uso. Con
                detalles: describe el desgaste o daño. Para reparar o repuestos:
                explica qué necesita reparación.
              </p>
              <div class="photos">
                @for (image of p.media || []; track image.id) {
                  <div>
                    <img
                      [src]="image.thumbnail_url"
                      alt="Foto real de la pieza"
                    /><button
                      type="button"
                      class="text-link"
                      (click)="removePhoto(image.id, 'pieza')"
                    >
                      Quitar
                    </button>
                  </div>
                }
              </div>
              <label class="file-label"
                >Agregar foto real de esta unidad
                <small>Hasta tres · se puede publicar sin foto</small
                ><input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  (change)="photo('pieza', $event)" /></label
              ><button class="button full">Guardar pieza</button>
            </fieldset>
          </form>
        </section>
      </div>
    }
    @if (batchAuto; as auto) {
      <div class="editor-overlay">
        <section
          class="editor-dialog wide"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-title"
        >
          <div class="section-heading">
            <div>
              <span class="eyebrow">Carga rápida por auto</span>
              <h2 id="batch-title">
                {{ auto.make }} {{ auto.model }} {{ auto.year }}
              </h2>
            </div>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          <p>
            Selecciona solo las piezas que tienes. Marca, modelo y año ya se
            conservan como origen.
          </p>
          <div class="suggestion-buttons">
            @for (name of suggestions(); track name) {
              <button class="button secondary" (click)="addBatch(name)">
                + {{ name }}
              </button>
            }
            <button class="button" (click)="addBatch('')">+ Otra pieza</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          <form (ngSubmit)="saveBatch()">
            <fieldset
              [disabled]="busy() || data()?.store.status === 'suspendido'"
            >
              @for (p of batch; track p.id; let i = $index) {
                <article class="line-editor">
                  <div class="section-heading">
                    <h3>{{ p.name || 'Nueva pieza' }}</h3>
                    <button
                      class="text-link danger"
                      type="button"
                      (click)="batch.splice(i, 1)"
                    >
                      Quitar
                    </button>
                  </div>
                  <div class="form-grid">
                    <label
                      >Nombre<input
                        [name]="p.id + 'name'"
                        maxlength="120"
                        [(ngModel)]="p.name" /></label
                    ><label
                      >Precio final CLP<input
                        [name]="p.id + 'price'"
                        type="number"
                        min="1"
                        [(ngModel)]="p.price"
                        placeholder="A cotizar" /></label
                    ><label
                      >Disponibilidad<select
                        [name]="p.id + 'availability'"
                        [(ngModel)]="p.availability"
                      >
                        <option value="disponible">Disponible</option>
                        <option value="vendida">Vendida</option>
                      </select></label
                    ><label
                      >Condición<select
                        [name]="p.id + 'condition'"
                        [(ngModel)]="p.condition"
                      >
                        <option value="nuevo">Nuevo</option>
                        <option value="buen_estado">Buen estado</option>
                        <option value="en_desarme">En desarme</option>
                        <option value="con_detalles">Con detalles</option>
                        <option value="para_reparar">
                          Para reparar o repuestos
                        </option>
                      </select></label
                    ><label
                      >Lado o posición<input
                        [name]="p.id + 'position'"
                        [(ngModel)]="p.position" /></label
                    ><label
                      >Referencia<input
                        [name]="p.id + 'ref'"
                        [(ngModel)]="p.partNumber" /></label
                    ><label
                      >Descripción y defectos<input
                        [name]="p.id + 'description'"
                        [(ngModel)]="p.description"
                    /></label>
                  </div>
                </article>
              }
              <p>
                Las filas completas se publican. Las incompletas quedan en
                borrador. Después puedes agregar fotos desde cada pieza.
              </p>
              <button class="button full" [disabled]="busy() || !batch.length">
                Guardar {{ batch.length }} piezas
              </button>
            </fieldset>
          </form>
        </section>
      </div>
    }
    <datalist id="inventory-makes">
      @for (make of makes(); track make) {
        <option [value]="make"></option>
      }
    </datalist>
    <datalist id="donor-models">
      @for (model of models(donorDraft?.make); track model) {
        <option [value]="model"></option>
      }
    </datalist>
    <datalist id="piece-models">
      @for (model of models(partDraft?.vehicle?.make); track model) {
        <option [value]="model"></option>
      }
    </datalist>
    <datalist id="piece-suggestions">
      @for (name of suggestions(); track name) {
        <option [value]="name"></option>
      }
    </datalist>
  </section>`,
})
export class InventoryPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  route = inject(ActivatedRoute);
  data = signal<any>(null);
  inbox = signal<any[]>([]);
  tab = 'inventory';
  query = '';
  donorDraft: any = null;
  partDraft: any = null;
  batchAuto: any = null;
  batch: any[] = [];
  condition = conditionLabel;
  publication = publicationLabel;
  statusLabel = storeStatusLabel;
  availability = availabilityLabel;
  makes() {
    return vehicleMakes(this.client.config());
  }
  models(make: string) {
    return vehicleModels(this.client.config(), make);
  }
  suggestions() {
    return [
      'Portalón',
      ...new Set<string>(
        Object.values(
          this.client.config()?.suggestions || {},
        ).flat() as string[],
      ),
    ];
  }
  changeDonor() {
    const d = this.data()?.donors.find(
      (d: any) => d.id === this.partDraft.donorId,
    );
    if (d)
      this.partDraft.vehicle = { make: d.make, model: d.model, year: d.year };
  }
  profile: any = {};
  brands = '';
  maxYear = new Date().getFullYear() + 1;
  ngOnInit() {
    if (typeof window === 'undefined') return;
    this.route.queryParams.subscribe((params) => {
      this.tab = params['tab'] || 'inventory';
    });
    void this.load();
  }
  async refresh() {
    await this.client.loadConfig(true);
    const result = await this.client.request(
      '/inventory',
      'GET',
      undefined,
      true,
    );
    this.data.set(result);
    this.inbox.set(await this.client.request('/inbox', 'GET', undefined, true));
    this.profile = {
      ...result.store.profile,
      phone: result.store.phone,
      status: result.store.status,
      revision: result.store.revision,
    };
    this.brands = (result.store.profile.brands || []).join(', ');
  }
  async load() {
    await this.task(() => this.refresh());
  }
  filteredDonors() {
    const query = this.query.toLowerCase();
    return (this.data()?.donors || []).filter((d: any) =>
      `${d.make} ${d.model} ${d.year} ${d.internal_code}`
        .toLowerCase()
        .includes(query),
    );
  }
  filteredParts() {
    const query = this.query.toLowerCase();
    return (this.data()?.parts || []).filter((p: any) =>
      `${p.name} ${p.part_number} ${p.details.internalCode} ${p.vehicle_make} ${p.vehicle_model} ${p.vehicle_year}`
        .toLowerCase()
        .includes(query),
    );
  }
  piecesFor(id: string) {
    return this.data()?.parts.filter((p: any) => p.donor_id === id).length || 0;
  }
  donorName(id: string) {
    const d = this.data()?.donors.find((d: any) => d.id === id);
    return d ? `${d.make} ${d.model} ${d.year}` : 'Pieza suelta';
  }
  openDonor(d?: any) {
    this.closeEditor(false);
    this.donorDraft = d
      ? {
          ...structuredClone(d),
          internalCode: d.internal_code,
          version: d.details.version,
          transmission: d.details.transmission,
          notes: d.details.notes,
        }
      : {
          id: uid(),
          revision: 0,
          make: '',
          model: '',
          year: null,
          engine: '',
          version: '',
          transmission: '',
          internalCode: '',
          notes: '',
          state: 'borrador',
          media: [],
        };
  }
  inputPart(p: any) {
    return {
      ...structuredClone(p),
      ...p.details,
      partNumber: p.part_number,
      donorId: p.donor_id,
      description: p.details.description || p.description,
      vehicle: {
        make: p.vehicle_make,
        model: p.vehicle_model,
        year: p.vehicle_year,
      },
      confirmAvailability: false,
    };
  }
  newPart() {
    return {
      id: uid(),
      revision: 0,
      donorId: null,
      name: '',
      system: 'Otros',
      partNumber: '',
      stock: 1,
      price: null,
      condition: 'buen_estado',
      state: 'borrador',
      availability: 'disponible',
      position: '',
      description: '',
      internalCode: '',
      leadTime: '',
      brand: '',
      vehicle: { make: '', model: '', year: null },
      media: [],
      confirmAvailability: false,
    };
  }
  openPart(p?: any) {
    this.closeEditor(false);
    this.partDraft = p ? this.inputPart(p) : this.newPart();
  }
  duplicate(p: any) {
    this.openPart(p);
    Object.assign(this.partDraft, {
      id: uid(),
      revision: 0,
      stock: 1,
      state: 'borrador',
      internalCode: '',
      media: [],
      confirmAvailability: false,
    });
    this.notice.set(
      'Copia creada como borrador. Confirma los datos de esta unidad.',
    );
  }
  closeEditor(ask = true) {
    if (
      ask &&
      (this.donorDraft || this.partDraft || this.batch.length) &&
      !confirm(
        '¿Cerrar el editor? Guarda primero los cambios que quieras conservar.',
      )
    )
      return;
    this.donorDraft = null;
    this.partDraft = null;
    this.batchAuto = null;
    this.batch = [];
  }
  @HostListener('window:beforeunload', ['$event']) warnBeforeUnload(
    event: BeforeUnloadEvent,
  ) {
    if (this.donorDraft || this.partDraft || this.batch.length) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  canLeave() {
    return (
      !(this.donorDraft || this.partDraft || this.batch.length) ||
      confirm(
        'Hay un editor abierto. ¿Salir sin guardar los cambios pendientes?',
      )
    );
  }
  async saveDonor() {
    await this.task(async () => {
      const draft = this.donorDraft;
      await this.client.request(
        '/inventory/donors/' + draft.id,
        'PUT',
        draft,
        true,
      );
      await this.refresh();
      const saved = this.data().donors.find((d: any) => d.id === draft.id);
      draft.revision = saved.revision;
      draft.media = saved.media;
      this.notice.set('Auto guardado. Puedes continuar cargando sus piezas.');
    });
  }
  async savePart() {
    await this.task(async () => {
      const draft = this.partDraft;
      await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts: [draft] },
        true,
      );
      await this.refresh();
      const saved = this.data().parts.find((p: any) => p.id === draft.id);
      Object.assign(draft, this.inputPart(saved));
      this.notice.set('Pieza guardada.');
    });
  }
  async quick(p: any, state: string) {
    await this.task(async () => {
      await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts: [{ ...this.inputPart(p), state }] },
        true,
      );
      await this.refresh();
      this.notice.set('Estado actualizado.');
    });
  }
  async sold(p: any) {
    await this.task(async () => {
      await this.client.request(
        '/inventory/parts',
        'PUT',
        {
          parts: [
            {
              ...this.inputPart(p),
              stock: 0,
              availability: 'vendida',
              confirmAvailability: true,
            },
          ],
        },
        true,
      );
      await this.refresh();
      this.notice.set(
        'Pieza marcada como vendida y retirada de los resultados.',
      );
    });
  }
  openBatch(auto: any) {
    this.closeEditor(false);
    this.batchAuto = structuredClone(auto);
  }
  batchFromDraft() {
    const auto = this.data().donors.find(
      (d: any) => d.id === this.donorDraft.id,
    );
    this.openBatch(auto);
  }
  addBatch(name: string) {
    if (this.batch.length >= 100) {
      this.error.set('Guarda este lote antes de continuar.');
      return;
    }
    const p = this.newPart();
    Object.assign(p, {
      name,

      donorId: this.batchAuto.id,
      confirmAvailability: true,
    });
    this.batch.push(p);
  }
  async saveBatch() {
    await this.task(async () => {
      const parts = this.batch.map((p) => ({
        ...p,
        state:
          p.name.trim() &&
          (['nuevo', 'buen_estado'].includes(p.condition) ||
            p.description.trim()) &&
          this.batchAuto.make &&
          this.batchAuto.model &&
          this.batchAuto.year
            ? 'publicado'
            : 'borrador',
      }));
      const result = await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts },
        true,
      );
      this.batch = [];
      this.batchAuto = null;
      await this.refresh();
      this.notice.set(
        `${result.published} piezas publicadas y ${result.drafts} borradores guardados.`,
      );
    });
  }
  async photo(type: string, event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    if (!file) return;
    await this.task(async () => {
      const draft = type === 'auto' ? this.donorDraft : this.partDraft;
      if (!draft.revision) {
        if (type === 'auto')
          await this.client.request(
            '/inventory/donors/' + draft.id,
            'PUT',
            { ...draft, state: 'borrador' },
            true,
          );
        else
          await this.client.request(
            '/inventory/parts',
            'PUT',
            { parts: [{ ...draft, state: 'borrador' }] },
            true,
          );
        await this.refresh();
        draft.revision = (
          type === 'auto' ? this.data().donors : this.data().parts
        ).find((x: any) => x.id === draft.id).revision;
      }
      const photo = await this.client.upload(type, draft.id, file);
      draft.media.push(photo);
      this.notice.set('Foto guardada.');
    });
    input.value = '';
  }
  async removePhoto(id: string, type: string) {
    await this.task(async () => {
      await this.client.request('/media/' + id, 'DELETE', undefined, true);
      const draft = type === 'auto' ? this.donorDraft : this.partDraft;
      draft.media = draft.media.filter((p: any) => p.id !== id);
    });
  }
  async saveProfile() {
    await this.task(async () => {
      const result = await this.client.request(
        '/inventory/profile',
        'PUT',
        {
          ...this.profile,
          brands: this.brands
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        },
        true,
      );
      await this.refresh();
      this.notice.set(
        result.phonePending
          ? 'Datos guardados. Trovio verificará el nuevo teléfono.'
          : 'Datos guardados.',
      );
    });
  }
}
