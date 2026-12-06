import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AutoClient, QuoteDraft } from './client';
import { AsyncPage, PrivatePhoto } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PrivatePhoto],
  template: `<section class="container section narrow-wide">
    <span class="eyebrow">Una solicitud, varias opciones</span>
    <h1>Cotiza los repuestos de tu auto</h1>
    <p>
      Describe hasta diez piezas y elige hasta cinco negocios de Santiago.
      Puedes incluir piezas que aún no están publicadas.
    </p>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (draft.warning()) {
      <p role="status" class="alert">{{ draft.warning() }}</p>
    }
    <form (ngSubmit)="send()" #form="ngForm">
      <fieldset [disabled]="busy()">
        <section class="panel">
          <h2>1. Tu vehículo</h2>
          <div class="form-grid">
            <label
              >Marca<input
                name="make"
                required
                maxlength="80"
                [(ngModel)]="draft.value().vehicle.make"
                (ngModelChange)="draft.persist()"
                placeholder="Toyota" /></label
            ><label
              >Modelo<input
                name="model"
                required
                maxlength="80"
                [(ngModel)]="draft.value().vehicle.model"
                (ngModelChange)="draft.persist()"
                placeholder="Yaris" /></label
            ><label
              >Año <span class="muted">Opcional</span
              ><input
                name="year"
                type="number"
                min="1886"
                [max]="maxYear"
                [(ngModel)]="draft.value().vehicle.year"
                (ngModelChange)="draft.persist()"
                placeholder="No lo sé" /></label
            ><label
              >Motor<input
                name="engine"
                maxlength="80"
                [(ngModel)]="draft.value().vehicle.engine"
                (ngModelChange)="draft.persist()"
                placeholder="No lo sé" /></label
            ><label
              >Versión<input
                name="version"
                maxlength="100"
                [(ngModel)]="draft.value().vehicle.version"
                (ngModelChange)="draft.persist()"
                placeholder="No lo sé" /></label
            ><label
              >Transmisión<select
                name="transmission"
                [(ngModel)]="draft.value().vehicle.transmission"
                (ngModelChange)="draft.persist()"
              >
                <option value="">No lo sé</option>
                <option>Manual</option>
                <option>Automática</option>
                <option>CVT</option>
              </select></label
            >
          </div>
        </section>
        <section class="panel">
          <div class="section-heading">
            <h2>2. Las piezas que necesitas</h2>
            <span>{{ draft.value().lines.length }} / 10</span>
          </div>
          @for (line of draft.value().lines; track line.id; let i = $index) {
            <article class="line-editor">
              <div class="section-heading">
                <h3>Pieza {{ i + 1 }}</h3>
                <button
                  class="text-link danger"
                  type="button"
                  (click)="draft.remove(i)"
                >
                  Quitar
                </button>
              </div>
              <div class="form-grid">
                <label class="span-2"
                  >Nombre de la pieza<input
                    [name]="line.id + 'name'"
                    required
                    maxlength="120"
                    [(ngModel)]="line.name"
                    (ngModelChange)="draft.persist()"
                    placeholder="Ej. foco delantero izquierdo" /></label
                ><label
                  >Cantidad<input
                    [name]="line.id + 'qty'"
                    type="number"
                    min="1"
                    max="10000"
                    required
                    [(ngModel)]="line.quantity"
                    (ngModelChange)="draft.persist()" /></label
                ><label
                  >Lado o posición<input
                    [name]="line.id + 'position'"
                    [(ngModel)]="line.position"
                    (ngModelChange)="draft.persist()"
                    placeholder="Izquierda desde el conductor" /></label
                ><label
                  >Código o referencia<input
                    [name]="line.id + 'ref'"
                    maxlength="80"
                    [(ngModel)]="line.partNumber"
                    (ngModelChange)="draft.persist()"
                    placeholder="Si lo conoces" /></label
                ><label class="span-2"
                  >Detalles<textarea
                    [name]="line.id + 'notes'"
                    maxlength="600"
                    [(ngModel)]="line.notes"
                    (ngModelChange)="draft.persist()"
                    placeholder="Color, medidas o datos que ayuden al negocio"
                  ></textarea>
                </label>
              </div>
              <div class="photos">
                @for (photoId of line.photoIds; track photoId) {
                  <div>
                    <auto-photo [id]="photoId" /><button
                      type="button"
                      class="text-link"
                      (click)="removePhoto(line, photoId)"
                    >
                      Quitar foto
                    </button>
                  </div>
                }
              </div>
              @if (client.user()) {
                <label class="file-label"
                  >Adjuntar foto de referencia
                  <small
                    >Máximo tres en toda la solicitud · privadas para tus
                    destinatarios</small
                  ><input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    (change)="upload(line, $event)"
                /></label>
              } @else {
                <p class="muted">
                  Puedes adjuntar fotografías después de ingresar. Tu lista se
                  conserva.
                </p>
              }
            </article>
          }
          <button
            class="button secondary"
            type="button"
            (click)="addLine()"
            [disabled]="draft.value().lines.length >= 10"
          >
            + Agregar otra pieza
          </button>
        </section>
        <section class="panel">
          <div class="section-heading">
            <h2>3. Elige a quién consultar</h2>
            <span>{{ draft.value().storeIds.length }} / 5</span>
          </div>
          <p>
            La selección no envía mensajes. Los negocios responden dentro de
            Trovio.
          </p>
          <button type="button" class="text-link" (click)="loadStores()">
            Actualizar negocios para esta marca
          </button>
          <div class="recipient-list">
            @for (store of stores(); track store.id) {
              <label class="recipient-option"
                ><input
                  type="checkbox"
                  [name]="'store-' + store.id"
                  [checked]="selected(store.id)"
                  (change)="toggle(store.id)"
                /><span
                  ><strong>{{ store.name }}</strong
                  ><span class="muted"
                    >{{ store.commune }} ·
                    {{
                      store.specialtyMatch
                        ? 'Declara atender esta marca'
                        : 'Consulta si atiende este vehículo'
                    }}</span
                  ><small>Correo verificado</small></span
                ></label
              >
            } @empty {
              <div class="empty">
                <p>
                  Aún no hay negocios habilitados para recibir esta consulta. Tu
                  lista seguirá guardada.
                </p>
                <a routerLink="/contacto">Contactar a Trovio</a>
              </div>
            }
          </div>
          @for (storeId of unavailable(); track storeId) {
            <p class="alert">
              Un negocio seleccionado ya no está disponible.
              <button type="button" (click)="toggle(storeId)">
                Quitar de destinatarios
              </button>
            </p>
          }
        </section>
        <section class="panel">
          <h2>4. Revisa y envía</h2>
          @if (!client.user()) {
            <p>
              Tu lista se conserva siete días en este navegador. Ingresa para
              enviar la solicitud y recibir respuestas privadas.
            </p>
            <div class="actions">
              <a
                class="button"
                routerLink="/login"
                [queryParams]="{ next: '/mi-lista' }"
                >Ingresar y continuar</a
              ><a
                class="text-link"
                routerLink="/registro"
                [queryParams]="{ next: '/mi-lista' }"
                >Crear cuenta</a
              >
            </div>
          } @else if (!client.profile()?.accepted) {
            <p>Acepta las condiciones del nuevo Trovio para continuar.</p>
            <a
              class="button"
              routerLink="/cuenta"
              [queryParams]="{ next: '/mi-lista' }"
              >Revisar condiciones</a
            >
          } @else if (!client.profile()?.verified) {
            <p>
              Verifica tu correo para enviar. Puedes seguir editando tu lista.
            </p>
            <a
              class="button"
              routerLink="/verificar-correo"
              [queryParams]="{ next: '/mi-lista' }"
              >Verificar mi correo</a
            >
          } @else {
            <div class="form-grid">
              <label
                >Tu nombre o alias<input
                  name="contactName"
                  required
                  maxlength="100"
                  [(ngModel)]="contact.name" /></label
              ><label
                >WhatsApp <span class="muted">Opcional</span
                ><input
                  name="contactPhone"
                  type="tel"
                  [(ngModel)]="contact.phone"
                  placeholder="+56 9…"
              /></label>
            </div>
            <label class="check"
              ><input
                name="sharePhone"
                type="checkbox"
                [(ngModel)]="contact.sharePhone"
              />Compartir mi WhatsApp con los negocios seleccionados</label
            >
            <div class="info-block">
              <strong
                >Enviarás {{ draft.value().lines.length }} piezas a
                {{ draft.value().storeIds.length }} negocios</strong
              >
              <p>
                @for (store of chosenStores(); track store.id) {
                  <span class="pill muted">{{ store.name }}</span>
                }
              </p>
              <p>
                Estos negocios recibirán tu nombre y correo
                {{ client.profile()?.email }} para responder a esta consulta. Tu
                WhatsApp solo se comparte si lo autorizas.
              </p>
              <small>El envío no reserva piezas ni confirma una compra.</small>
            </div>
            <button
              class="button full"
              [disabled]="
                busy() ||
                form.invalid ||
                !draft.value().lines.length ||
                !draft.value().storeIds.length ||
                unavailable().length
              "
            >
              {{
                busy()
                  ? 'Registrando solicitud…'
                  : 'Enviar solicitud a los negocios'
              }}
            </button>
          }
        </section>
      </fieldset>
    </form>
    @if (draft.value().lines.length) {
      <button type="button" class="text-link danger" (click)="clear()">
        Vaciar mi lista
      </button>
    }
    @if (chosenStores().length) {
      <section class="panel">
        <h2>También puedes consultar directamente</h2>
        <p>
          Estos enlaces abren un mensaje editable. Elige enviarlo en WhatsApp;
          no se registra como solicitud dentro de Trovio.
        </p>
        @for (store of chosenStores(); track store.id) {
          @if (store.profile.whatsapp && store.phone) {
            <a
              class="button secondary"
              [href]="direct(store)"
              target="_blank"
              rel="noopener"
              >WhatsApp de {{ store.name }}</a
            >
          }
        }
      </section>
    }
  </section>`,
})
export class ListPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  draft = inject(QuoteDraft);
  router = inject(Router);
  stores = signal<any[]>([]);
  contact: any = { name: '', phone: '', sharePhone: false };
  maxYear = new Date().getFullYear() + 1;
  async ngOnInit() {
    if (typeof window === 'undefined') return;
    await this.client.ready();
    this.contact.name = this.client.profile()?.name || '';
    await this.loadStores();
  }
  async loadStores() {
    await this.task(async () =>
      this.stores.set(
        await this.client.request(
          '/stores?make=' + encodeURIComponent(this.draft.value().vehicle.make),
        ),
      ),
    );
  }
  selected(id: string) {
    return this.draft.value().storeIds.includes(id);
  }
  chosenStores() {
    return this.stores().filter((s) => this.selected(s.id));
  }
  unavailable() {
    return this.draft
      .value()
      .storeIds.filter((id: string) => !this.stores().some((s) => s.id === id));
  }
  toggle(id: string) {
    const value = this.draft.value();
    if (this.selected(id))
      value.storeIds = value.storeIds.filter((s: string) => s !== id);
    else if (value.storeIds.length < 5) value.storeIds.push(id);
    else this.error.set('Puedes seleccionar hasta cinco negocios.');
    this.draft.persist();
  }
  addLine() {
    void this.task(async () => this.draft.add());
  }
  clear() {
    if (confirm('¿Vaciar tu lista de piezas?')) this.draft.reset();
  }
  async send() {
    this.draft.persist();
    await this.task(async () => {
      const result = await this.client.request(
        '/quotes',
        'POST',
        { ...this.draft.value(), contact: this.contact },
        true,
      );
      this.draft.reset();
      await this.router.navigate(['/mis-solicitudes', result.id]);
    });
  }
  async upload(line: any, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    await this.task(async () => {
      const result = await this.client.upload(
        'solicitud',
        this.draft.value().id,
        file,
      );
      line.photoIds.push(result.id);
      this.draft.value().photoOwnerId = this.client.user()?.uid;
      this.draft.persist();
    });
    input.value = '';
  }
  async removePhoto(line: any, id: string) {
    await this.task(async () => {
      await this.client.request(`/media/${id}`, 'DELETE', undefined, true);
      line.photoIds = line.photoIds.filter((p: string) => p !== id);
      this.draft.persist();
    });
  }
  direct(store: any) {
    const v = this.draft.value();
    const message = `Hola, necesito cotizar para ${v.vehicle.make} ${v.vehicle.model} ${v.vehicle.year || '(año por confirmar)'}:\n${v.lines.map((l: any) => `${l.quantity} × ${l.name} ${l.position || ''} ${l.partNumber || ''}`).join('\n')}\n¿Me confirman disponibilidad, aplicación y precio? Consulta preparada en Trovio.`;
    return `https://wa.me/${store.phone}?text=${encodeURIComponent(message)}`;
  }
}
