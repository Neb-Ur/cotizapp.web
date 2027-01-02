import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AutoClient, errorText } from './client';
import { placements } from './advertising';

@Component({
  selector: 'ad-manager',
  imports: [FormsModule, RouterLink, DatePipe],
  template: ` @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (busy()) {
      <p role="status">Procesando…</p>
    }
    <fieldset [disabled]="busy()">
      @if (draft; as d) {
        <div class="bar">
          <strong>{{ d.id ? 'Editar campaña' : 'Nueva campaña' }}</strong
          ><button (click)="close()">Volver</button>
        </div>
        <form class="panel" ngNativeValidate (ngSubmit)="save()">
          @if (!d.id) {
            <details>
              <summary>
                {{
                  d.store_id ? 'Espacio reservado para ' + d.company : 'Vincular a un negocio registrado'
                }}
              </summary>
              <div class="bar">
                <input name="shop" placeholder="Nombre del negocio" [(ngModel)]="shop" /><button
                  type="button"
                  (click)="find(0)"
                >
                  Buscar
                </button>
              </div>
              @for (item of shops; track item.id) {
                <button type="button" (click)="choose(item)">
                  {{ item.business_name }} · {{ item.id }}
                </button>
              }
              <div class="bar">
                @if (shopPage) {
                  <button type="button" (click)="find(shopPage - 1)">Anterior</button>
                }
                @if (shops.length === 15) {
                  <button type="button" (click)="find(shopPage + 1)">Siguiente</button>
                }
              </div>
            </details>
          }
          @if (d.store_id) {
            <small
              >Negocio vinculado · {{ d.store_id }}. Guarda sin publicar para que pueda cargar sus
              imágenes.</small
            >
          }
          <div class="fields">
            <label
              >Empresa<input
                required
                maxlength="100"
                name="company"
                [(ngModel)]="d.company"
                [readonly]="!!d.confirmed_at"
            /></label>
            <label
              >Nombre de campaña<input required name="name" maxlength="100" [(ngModel)]="d.name"
            /></label>
            <label
              >Contacto privado<input name="contact" maxlength="150" [(ngModel)]="d.contact"
            /></label>
          </div>
          <div class="fields">
            <label
              >Inicio en Chile<input
                type="date"
                name="start"
                [(ngModel)]="d.start"
                [required]="d.enabled"
            /></label>
            <label
              >Último día en Chile<input
                type="date"
                name="finish"
                [(ngModel)]="d.finish"
                [required]="d.enabled"
            /></label>
            <label
              >Prioridad de 1 a 5<input
                type="number"
                required
                min="1"
                max="5"
                name="weight"
                [(ngModel)]="d.weight"
            /></label>
          </div>
          @if (whatsapp(d.contact)) {
            <a [href]="whatsapp(d.contact)" target="_blank" rel="noopener">Contactar por WhatsApp ↗</a>
          }
          <h3>Imágenes y vista previa</h3>
          <small
            >JPG, PNG o WebP, hasta 5 MB por imagen. Usa material autorizado para difusión
            pública.</small
          >
          @for (k of formats; track k) {
            <label
              >{{ k === 'mobile' ? 'Celular · 1080 × 360 (3:1)' : 'Escritorio · 1920 × 320 (6:1)' }}
              <input type="file" accept="image/png,image/jpeg,image/webp" (change)="upload(k, $event)" />
            </label>
            @if (d[k] || images[k]) {
              <img [src]="d[k] || images[k]" [class.mobile]="k === 'mobile'" [alt]="'Banner ' + k" />
            }
          }
          <label
            >Al pulsar el banner<select name="target" [(ngModel)]="d.target">
              <option value="whatsapp">Abrir WhatsApp</option>
              <option value="web">Abrir sitio, perfil o ficha</option>
            </select></label
          >
          @if (d.target === 'web') {
            <label
              >Destino HTTPS<input
                name="url"
                type="url"
                maxlength="1500"
                placeholder="https://..."
                [(ngModel)]="d.url"
                [required]="d.enabled"
            /></label>
          } @else {
            <label
              >WhatsApp con código de país<input
                name="phone"
                type="tel"
                placeholder="+56 9…"
                [(ngModel)]="d.phone"
                [required]="d.enabled"
            /></label>
            <label
              >Mensaje sugerido<input name="message" maxlength="300" [(ngModel)]="d.message"
            /></label>
          }
          @if (destination()) {
            <a [href]="destination()" target="_blank" rel="noopener noreferrer">Probar destino ↗</a>
          }
          <details>
            <summary>Preferencias de audiencia</summary>
            <p>
              Se da prioridad a las coincidencias con la última búsqueda consentida en esta pestaña. Los
              campos vacíos son generales.
            </p>
            <div class="fields">
              <label>Región<input name="region" [(ngModel)]="d.region" /></label>
              <label>Marca<input name="make" [(ngModel)]="d.make" /></label>
              <label>Categoría<input name="category" [(ngModel)]="d.category" /></label>
            </div>
          </details>
          <h3>Acuerdo comercial</h3>
          <small
            >Solo registro interno. No se inicia ningún cobro. No ingreses claves ni datos
            bancarios.</small
          >
          <div class="fields">
            <label
              >Pago<select name="payment" [(ngModel)]="d.payment" [disabled]="!!d.confirmed_at">
                <option value="pending">Pendiente de transferencia</option>
                <option value="transfer">Transferencia recibida</option>
                <option value="courtesy">Cortesía</option>
              </select></label
            >
            @if (d.payment !== 'courtesy') {
              <label
                >Monto acordado en CLP<input
                  type="number"
                  name="amount"
                  [(ngModel)]="d.amount"
                  [readonly]="!!d.confirmed_at"
                  required
                  [min]="d.payment === 'transfer' ? 1 : 0"
                  max="2000000000"
              /></label>
            }
          </div>
          @if (d.confirmed_at) {
            <p>
              Transferencia registrada el {{ d.confirmed_at | date: 'dd/MM/yyyy HH:mm' }}. Para otra
              venta, utiliza Renovar.
            </p>
          } @else if (d.payment === 'transfer') {
            <label class="switch"
              ><input type="checkbox" required name="confirm" [(ngModel)]="d.confirm" />Verifiqué el
              abono en mi cuenta bancaria. Este registro quedará confirmado.</label
            >
          }
          <label
            >Motivo de rechazo visible al negocio · Deja vacío para aprobar<textarea
              name="reason"
              maxlength="400"
              [(ngModel)]="d.reason"
              (ngModelChange)="d.enabled = false"
            ></textarea>
          </label>
          <label
            >Notas privadas<textarea name="notes" maxlength="500" [(ngModel)]="d.notes"></textarea>
          </label>
          <label class="switch"
            ><input
              type="checkbox"
              name="enabled"
              [(ngModel)]="d.enabled"
              [disabled]="d.payment === 'pending' || !!d.reason"
            />Autorizar publicación durante las fechas indicadas</label
          >
          <div class="bar">
            <button class="button" type="submit">
              {{ d.enabled && d.payment !== 'pending' ? 'Guardar y habilitar' : 'Guardar sin publicar' }}
            </button>
            <button type="button" (click)="close()">Cancelar</button>
          </div>
        </form>
      } @else if (data(); as result) {
        <div class="bar">
          <button class="button" (click)="edit()">+ Nueva campaña</button>
          <a routerLink="/publicidad" target="_blank">Ver página comercial ↗</a
          ><button (click)="load(page)">Actualizar</button>
        </div>
        <div class="summary">
          <span
            >Habilitadas hoy<b>{{ result.stats.live }}</b></span
          >
          <span
            >Pagos pendientes<b>{{ result.stats.pending }}</b></span
          >
          <span
            >Por cobrar<b>{{ money(result.stats.unpaid) }}</b></span
          >
          <span
            >Vencen en 7 días<b>{{ result.stats.expiring }}</b></span
          >
          <span
            >Transferencias del mes<b>{{ money(result.stats.revenue) }}</b></span
          >
        </div>
        <details class="panel">
          <summary>Rotación y publicidad de Trovio</summary>
          @for (opt of switches; track opt[0]) {
            <label class="switch"
              ><input type="checkbox" [(ngModel)]="settings[opt[0]]" />{{ opt[1] }}</label
            >
          }
          <div class="fields">
            <label
              >Tarifa por 30 días (CLP)<input type="number" min="100" [(ngModel)]="settings.price"
            /></label>
            <label
              >Descuento permanente (%)<input
                type="number"
                min="0"
                max="99"
                [(ngModel)]="settings.discount"
            /></label>
            <label
              >Reserva mínima (%)<input type="number" min="1" max="100" [(ngModel)]="settings.reserve"
            /></label>
            <label
              >Máximo de banners (2–5)<input type="number" min="2" max="5" [(ngModel)]="settings.slots"
            /></label>
            <label
              >Segundos (4–60)<input type="number" min="4" max="60" [(ngModel)]="settings.seconds"
            /></label>
          </div>
          <p>
            Se redondea hacia arriba a espacios completos. La proporción de vistas reales puede variar.
          </p>
          @for (own of result.own; track own.campaign) {
            <p>
              {{ placements[own.campaign]?.title }} · {{ own.views }} vistas · {{ own.clicks }} clics
            </p>
          }
          <button class="button" (click)="configure()">Guardar configuración</button>
        </details>
        @if (!result.settings.commercial) {
          <p class="alert">La publicidad comercial está desactivada.</p>
        }
        <div class="bar">
          <select aria-label="Filtrar estado" [(ngModel)]="filter" (change)="load(0)">
            <option value="">Todos los estados</option>
            @for (
              opt of [
                'Pendiente de transferencia',
                'En revisión',
                'Rechazada',
                'Activa',
                'Pausada',
                'Programada',
                'Finalizada',
              ];
              track opt
            ) {
              <option>{{ opt }}</option>
            }</select
          ><input
            type="search"
            placeholder="Empresa o campaña"
            aria-label="Empresa o campaña"
            [(ngModel)]="search"
            (keydown.enter)="load(0)"
          /><button (click)="load(0)">Buscar</button>
        </div>
        <small
          >Vistas y clics con consentimiento, una vez por banner y carga de portada. WhatsApp mide
          aperturas del enlace.</small
        >
        <div class="sheet">
          <table>
            <thead>
              <tr>
                <th>Campaña</th>
                <th>Estado</th>
                <th>Rendimiento</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              @for (row of result.rows; track row.id) {
                <tr>
                  <td>
                    <b>{{ row.data.company }}</b
                    ><br />{{ row.data.name }}<br />{{ money(row.data.amount) }}
                  </td>
                  <td>
                    {{ status(row) }}<br /><small
                      >{{
                        row.data.payment === 'courtesy'
                          ? 'Cortesía'
                          : row.confirmed_at
                            ? 'Transferencia'
                            : 'Pendiente'
                      }}<br />{{ row.start }} → {{ row.finish }}</small
                    >
                  </td>
                  <td>
                    {{ row.views || 0 }} vistas<br />{{ row.clicks || 0 }} clics<br />{{
                      row.whatsapp || 0
                    }}
                    WhatsApp
                    @if (row.views) {
                      <br />{{ ((100 * (row.clicks || 0)) / row.views).toFixed(1) }}% de clics
                    }
                  </td>
                  <td>
                    <button (click)="edit(row)">Editar</button>
                    @if (row.enabled) {
                      <button (click)="pause(row)">Pausar</button>
                    }
                    @if (!row.preview) {
                      <button (click)="edit(row, true)">Renovar</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4">No hay campañas para mostrar.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="bar">
          <button [disabled]="!page" (click)="load(page - 1)">Anterior</button> {{ page + 1 }} de
          {{ last() }} · {{ result.total }} campañas
          <button [disabled]="page + 1 >= last()" (click)="load(page + 1)">Siguiente</button>
        </div>
      } @else {
        <button (click)="load(0)">Cargar campañas</button>
      }
    </fieldset>`,
  styles: `
    :host,
    fieldset,
    .panel {
      display: grid;
      min-width: 0;
      gap: 12px;
      grid-template-columns: minmax(0, 1fr);
    }
    .bar,
    .switch {
      display: flex;
      align-items: center;
      flex-direction: row;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: space-between;
    }
    .switch {
      justify-content: start;
      margin: 14px 0;
    }
    .bar input {
      flex: 1;
      min-width: 120px;
    }
    button:not(.button) {
      color: inherit;
      background: white;
      border: 1px solid #cedee4;
      border-radius: 9px;
      padding: 9px;
      font-weight: 650;
      cursor: pointer;
    }
    .summary,
    .fields {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
    }
    .summary {
      background: #102e43;
      color: white;
      border-radius: 14px;
      padding: 14px;
      font-size: 13px;
    }
    .summary b {
      display: block;
      font-size: 20px;
    }
    .sheet {
      overflow: auto;
      border-radius: 14px;
      background: white;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th,
    td {
      padding: 10px;
      text-align: left;
      border-bottom: 1px solid #e0e7ec;
      overflow-wrap: anywhere;
      min-width: 100px;
    }
    th {
      background: #e5edf1;
    }
    td button {
      margin: 2px;
    }
    summary {
      cursor: pointer;
      font-weight: 700;
    }
    details.panel {
      display: block;
    }
    img {
      border-radius: 12px;
      width: 100%;
    }
    .mobile {
      max-width: 390px;
    }
    @media (max-width: 650px) {
      .summary {
        grid-template-columns: 1fr 1fr;
      }
      .summary b {
        font-size: 17px;
      }
      th,
      td {
        font-size: 12px;
        min-width: 84px;
        padding: 6px;
      }
      .panel {
        padding: 14px;
      }
    }
  `,
})
export class AdManager {
  client = inject(AutoClient);
  formats = ['mobile', 'desktop'];
  placements = placements;
  switches = [
    ['commercial', 'Campañas comerciales'],
    ['house', 'Banners propios de Trovio'],
    ['link', 'Mostrar Anúnciate aquí'],
    ['targeted', 'Priorizar coincidencias de búsqueda'],
  ];
  draft: any;
  data = signal<any>(null);
  settings: any = {};
  busy = signal(false);
  error = signal('');
  notice = signal('');
  search = '';
  filter = '';
  images: any = {};
  shop = '';
  shops: any[] = [];
  shopPage = 0;
  find(page: number) {
    return this.run(async () => {
      this.shops = await this.api({ action: 'stores', search: this.shop, page });
      this.shopPage = page;
    });
  }
  choose(item: any) {
    this.draft.store_id = item.id;
    this.draft.company = item.business_name;
    this.draft.amount = Math.round((this.settings.price * (100 - this.settings.discount)) / 100);
  }
  page = 0;
  money(n: any) {
    return '$' + Number(n).toLocaleString('es-CL');
  }
  ngOnInit() {
    void this.load(0);
  }
  last() {
    return Math.max(1, Math.ceil(this.data().total / 15));
  }
  api(body: any) {
    return this.client.request('/admin/ads', 'POST', body, true);
  }
  async run(fn: () => Promise<void>) {
    if (this.busy()) return;
    this.error.set('');
    this.notice.set('');
    this.busy.set(true);
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
      window.scrollTo(0, 0);
    } finally {
      this.busy.set(false);
    }
  }
  async refresh(page: number) {
    const data = await this.api({ action: 'list', search: this.search, page, status: this.filter });
    this.settings = { ...data.settings };
    this.data.set(data);
    this.page = page;
  }
  load(page: number) {
    return this.run(() => this.refresh(page));
  }
  status(r: any) {
    if (r.status) return r.status;
    const today = this.data().stats.today;
    if (r.finish && r.finish < today) return 'Finalizada';
    if (!r.enabled) return r.data.payment === 'pending' ? 'Borrador' : 'Pausada';
    return r.start > today ? 'Programada' : 'Activa';
  }
  edit(r?: any, renew = false) {
    this.error.set('');
    this.notice.set('');
    this.images = {};
    this.shops = [];
    this.shop = '';
    this.shopPage = 0;
    if (r?.preview && !renew)
      void this.run(async () => {
        this.images = await this.api({ action: 'images', id: r.id });
      });
    this.draft = {
      target: 'whatsapp',
      payment: 'pending',
      weight: 1,
      amount: this.settings.price || 0,
      start: this.data().stats.today,
      message: 'Hola, vi tu publicidad en Trovio.',
      ...r?.data,
      ...(r && !renew ? { ...r, data: undefined } : { enabled: false, payment: 'pending' }),
    };
    if (renew && r?.store_id) this.choose({ id: r.store_id, business_name: r.data.company });
    window.scrollTo(0, 0);
  }
  close() {
    this.draft = null;
    this.error.set('');
  }
  upload(kind: string, e: Event) {
    const input = e.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file) return;
    return this.run(async () => {
      if (file.size > 5242880) {
        this.error.set('El tamaño máximo es 5 MB.');
        window.scrollTo(0, 0);
        return;
      }
      this.draft[kind] = (await this.client.upload('banner', kind, file)).url;
    });
  }
  whatsapp(contact: string) {
    const number = String(contact || '').replace(/[+ ()-]/g, '');
    return /^[1-9]\d{7,14}$/.test(number) ? 'https://wa.me/' + number : '';
  }
  destination() {
    const d = this.draft;
    if (d.target === 'web') return /^https:\/\//i.test(d.url || '') ? d.url : '';
    const phone = String(d.phone || '').replace(/[+ ()-]/g, '');
    return /^[1-9]\d{7,14}$/.test(phone)
      ? 'https://wa.me/' + phone + '?text=' + encodeURIComponent(d.message || '')
      : '';
  }
  save() {
    return this.run(async () => {
      const d = this.draft;
      await this.api({ ...d, action: 'save', enabled: d.payment !== 'pending' && !!d.enabled });
      this.close();
      this.search = '';
      this.notice.set('Campaña guardada.');
      window.scrollTo(0, 0);
      await this.refresh(0);
    });
  }
  pause(r: any) {
    return this.run(async () => {
      await this.api({
        ...r.data,
        id: r.id,
        version: r.version,
        start: r.start,
        finish: r.finish,
        enabled: false,
        action: 'save',
      });
      this.notice.set('Campaña pausada.');
      await this.refresh(this.page);
    });
  }
  configure() {
    return this.run(async () => {
      await this.api({ ...this.settings, action: 'settings' });
      this.client.priceCache = undefined;
      this.notice.set('Configuración actualizada.');
      await this.refresh(0);
    });
  }
}
