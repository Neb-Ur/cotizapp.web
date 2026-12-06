import { conditionLabel, availabilityLabel } from './piece-fields';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, QuoteDraft } from './client';
import { AsyncPage, PrivatePhoto } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, PrivatePhoto],
  template: `<section class="container section">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Tus consultas de repuestos</span>
        <h1>
          {{ quote() ? 'Respuestas a tu cotización' : 'Mis solicitudes' }}
        </h1>
      </div>
      <a class="button secondary" routerLink="/mi-lista">Nueva solicitud</a>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (busy()) {
      <p role="status">Cargando solicitudes…</p>
    }
    @if (quote(); as q) {
      <a routerLink="/mis-solicitudes">← Todas mis solicitudes</a>
      <section class="panel space-top">
        <div class="section-heading">
          <div>
            <span class="pill">{{ state(q.state) }}</span>
            <h2>
              {{ q.vehicle.make }} {{ q.vehicle.model }}
              {{ q.vehicle.year || 'Año por confirmar' }}
            </h2>
            <p>{{ q.vehicle.engine }} {{ q.vehicle.transmission }}</p>
          </div>
          <div>
            <p>
              Referencia: <strong>{{ q.id.slice(0, 8).toUpperCase() }}</strong>
            </p>
            <p class="muted">
              Vence: {{ q.expires_at | date: 'dd/MM/yyyy HH:mm' }}
            </p>
          </div>
        </div>
        <div class="requested-lines">
          @for (line of q.lines; track line.id) {
            <div>
              <strong>{{ line.data.quantity }} × {{ line.data.name }}</strong>
              <p>
                {{ line.data.position }} {{ line.data.partNumber }}
                {{ line.data.notes }}
              </p>
              <div class="photos">
                @for (photoId of line.data.photoIds; track photoId) {
                  <auto-photo [id]="photoId" />
                }
              </div>
            </div>
          }
        </div>
        <p class="muted">
          Tu solicitud está registrada en Trovio. Revisa aquí las respuestas de
          los negocios; por ahora no enviamos avisos por correo.
        </p>
        <div class="actions">
          <button class="button secondary" (click)="load()">
            Actualizar respuestas
          </button>
          @if (!support) {
            @if (q.state === 'abierta') {
              <button class="button" (click)="close('cerrada')">
                Encontré las piezas</button
              ><button class="text-link" (click)="close('cancelada')">
                Ya no las necesito
              </button>
            }
            <button class="text-link" (click)="copy()">
              Copiar y modificar solicitud
            </button>
          }
        </div>
      </section>
      <div class="section-heading">
        <div>
          <h2>Compara qué cubre cada negocio</h2>
          <p>
            Las respuestas parciales muestran solo el subtotal de las piezas
            confirmadas.
          </p>
        </div>
      </div>
      <div class="response-grid">
        @for (recipient of q.recipients; track recipient.id) {
          <article class="response-card">
            <div class="response-head">
              <h2>{{ recipient.business_name }}</h2>
              @if (recipient.auto_status === 'suspendido') {
                <p class="alert error">Oferta retirada: negocio en revisión.</p>
              } @else if (recipient.current; as response) {
                <span class="pill" [class.success]="response.summary.complete"
                  >{{ response.summary.covered }} de
                  {{ response.summary.totalLines }} piezas confirmadas</span
                >
                <p>
                  {{ response.summary.valid ? 'Vigente hasta' : 'Venció el' }}
                  {{ response.expires_at | date: 'dd/MM/yyyy HH:mm' }}
                </p>
              } @else {
                <span class="pill muted">Esperando respuesta</span>
              }
            </div>
            @if (recipient.current; as response) {
              @for (line of q.lines; track line.id) {
                @if (answer(response, line.id); as offered) {
                  <div class="response-line">
                    <h3>{{ line.data.name }}</h3>
                    @if (offered.state === 'disponible') {
                      <p class="line-price">
                        {{
                          offered.price
                            | currency: 'CLP' : 'symbol-narrow' : '1.0-0'
                        }}
                        <small>por unidad</small>
                      </p>
                      <p>
                        {{ offered.quantity }} de
                        {{ line.data.quantity }} unidades ·
                        {{ condition(offered.condition) }}
                      </p>
                      <p
                        class="fitment"
                        [class.warning]="offered.fitment !== 'confirmada'"
                      >
                        {{
                          offered.fitment === 'confirmada'
                            ? 'Aplicación confirmada por el negocio'
                            : 'Aplicación por confirmar'
                        }}
                      </p>
                      <p>Entrega o desmontaje: {{ offered.leadTime }}</p>
                    } @else {
                      <strong>{{
                        offered.state === 'no_disponible'
                          ? 'No disponible'
                          : 'Necesita más datos'
                      }}</strong>
                    }
                    <p>{{ offered.notes }}</p>
                    <div class="photos">
                      @for (photoId of offered.photoIds; track photoId) {
                        <auto-photo [id]="photoId" />
                      }
                    </div>
                  </div>
                }
              }
              <div class="response-total">
                <span>{{
                  response.summary.complete
                    ? 'Total por todas las piezas'
                    : 'Total por las piezas confirmadas'
                }}</span><strong>{{
                  response.summary.total === null
                    ? 'Por confirmar'
                    : (response.summary.total
                      | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                }}</strong>
                @if (response.data.extraCostsPending) {
                  <p>Hay cargos pendientes de confirmar.</p>
                }
                <p>{{ response.data.notes }}</p>
                <p>{{ response.data.pickup }}</p>
                <small
                  >Coordina retiro o despacho directamente con el negocio.
                  Contactar no crea un pedido ni reserva stock.</small
                >
              </div>
              @if (recipient.history.length > 1) {
                <details>
                  <summary>
                    Ver {{ recipient.history.length - 1 }} versiones anteriores
                  </summary>
                  @for (
                    previous of recipient.history.slice(1);
                    track previous.id
                  ) {
                    <p>
                      Versión {{ previous.revision }} ·
                      {{ previous.created_at | date: 'dd/MM/yyyy HH:mm' }} ·
                      Sustituida
                    </p>
                    @for (line of previous.data.lines; track line.lineId) {
                      <p>
                        {{ lineName(line.lineId) }} · {{ line.state }}
                        @if (line.price) {
                          ·
                          {{
                            line.price
                              | currency: 'CLP' : 'symbol-narrow' : '1.0-0'
                          }}
                        }
                      </p>
                    }
                  }
                </details>
              }
            }
            @if (
              recipient.public_phone && recipient.auto_status !== 'suspendido'
            ) {
              <div class="stack">
                @if (recipient.auto_profile.whatsapp) {
                  <a
                    class="button whatsapp"
                    [href]="contact(recipient)"
                    target="_blank"
                    rel="noopener"
                    >Consultar por WhatsApp</a
                  >
                }
                <a
                  class="button secondary"
                  [href]="'tel:+' + recipient.public_phone"
                  >Llamar al negocio</a
                >
              </div>
            }
          </article>
        }
      </div>
      <p class="muted">
        Trovio muestra la condición y aplicación declaradas por cada negocio.
        Revisa los detalles de la unidad ofrecida antes de comprar.
      </p>
    } @else {
      <div class="request-list">
        @for (q of requests(); track q.id) {
          <a class="panel request-row" [routerLink]="['/mis-solicitudes', q.id]"
            ><div>
              <span class="pill muted">{{ state(q.state) }}</span>
              <h2>
                {{ q.vehicle.make }} {{ q.vehicle.model }}
                {{ q.vehicle.year || '' }}
              </h2>
              <p>{{ q.created_at | date: 'dd/MM/yyyy HH:mm' }}</p>
            </div>
            <strong
              >{{ q.responses }} / {{ q.recipients }} respuestas →</strong
            ></a
          >
        } @empty {
          <div class="empty">
            <h2>Tus próximas opciones empiezan con una consulta</h2>
            <p>Agrega piezas del catálogo o escribe las que necesitas.</p>
            <a class="button" routerLink="/mi-lista"
              >Armar mi primera solicitud</a
            >
          </div>
        }
      </div>
    }
  </section>`,
})
export class QuotesPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  draft = inject(QuoteDraft);
  route = inject(ActivatedRoute);
  router = inject(Router);
  requests = signal<any[]>([]);
  quote = signal<any>(null);
  support = false;
  ngOnInit() {
    this.support = this.route.snapshot.data['support'] === true;
    if (typeof window !== 'undefined')
      this.route.params.subscribe(() => void this.load());
  }
  async load() {
    await this.task(async () => {
      const id = this.route.snapshot.paramMap.get('id');
      if (id)
        this.quote.set(
          await this.client.request(
            `/${this.support ? 'admin/' : ''}quotes/${id}`,
            'GET',
            undefined,
            true,
          ),
        );
      else {
        this.quote.set(null);
        this.requests.set(
          await this.client.request('/quotes', 'GET', undefined, true),
        );
      }
    });
  }
  state(v: string) {
    return (
      (
        {
          abierta: 'Abierta',
          cerrada: 'Cerrada',
          cancelada: 'Cancelada',
          vencida: 'Vencida',
        } as any
      )[v] || v
    );
  }
  condition = conditionLabel;
  answer(response: any, lineId: string) {
    return response.data.lines.find((l: any) => l.lineId === lineId);
  }
  lineName(id: string) {
    return (
      this.quote()?.lines.find((l: any) => l.id === id)?.data.name || 'Pieza'
    );
  }
  async close(state: string) {
    if (
      !confirm(
        state === 'cerrada'
          ? '¿Cerrar esta consulta porque encontraste las piezas? No confirma una venta.'
          : '¿Cancelar esta consulta? Los negocios dejarán de recibir recordatorios.',
      )
    )
      return;
    await this.task(async () => {
      await this.client.request(
        '/quotes/' + this.quote().id,
        'PATCH',
        { state },
        true,
      );
      this.quote.set(
        await this.client.request(
          '/quotes/' + this.quote().id,
          'GET',
          undefined,
          true,
        ),
      );
    });
  }
  copy() {
    this.draft.copy(this.quote());
    void this.router.navigateByUrl('/mi-lista');
  }
  contact(r: any) {
    return `https://wa.me/${r.public_phone}?text=${encodeURIComponent(`Hola, consulto por mi solicitud Trovio ${this.quote().id.slice(0, 8).toUpperCase()} para ${this.quote().vehicle.make} ${this.quote().vehicle.model}. Quiero confirmar las piezas que me cotizaron.`)}`;
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PrivatePhoto],
  template: `<section class="container section narrow-wide">
    <a routerLink="/mi-negocio" [queryParams]="{ tab: 'inbox' }"
      >← Cotizaciones recibidas</a
    >
    <h1>Responde la consulta por piezas</h1>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (received(); as r) {
      <section class="panel">
        <span class="pill">{{ r.quote_state }}</span>
        <h2>
          {{ r.vehicle.make }} {{ r.vehicle.model }}
          {{ r.vehicle.year || 'Año por confirmar' }}
        </h2>
        <p>
          {{ r.vehicle.engine || 'Motor no informado' }} ·
          {{ r.vehicle.version }} {{ r.vehicle.transmission }}
        </p>
        <p>
          Consulta de {{ r.contact.name }} ·
          <a [href]="'mailto:' + r.contact.email">{{ r.contact.email }}</a>
          @if (r.contact.phone) {
            ·
            <a
              [href]="'https://wa.me/' + r.contact.phone"
              target="_blank"
              rel="noopener"
              >WhatsApp compartido</a
            >
          }
        </p>
        <p>Vence: {{ r.expires_at | date: 'dd/MM/yyyy HH:mm' }}</p>
      </section>
      <form (ngSubmit)="send(false)" #form="ngForm">
        <fieldset [disabled]="busy() || closed()">
          @for (original of r.lines; track original.id; let i = $index) {
            <section class="panel">
              <span class="eyebrow">Pieza solicitada {{ i + 1 }}</span>
              <h2>{{ original.data.quantity }} × {{ original.data.name }}</h2>
              <p>
                {{ original.data.position }} {{ original.data.partNumber }}
                {{ original.data.notes }}
              </p>
              <div class="photos">
                @for (photoId of original.data.photoIds; track photoId) {
                  <auto-photo [id]="photoId" />
                }
              </div>
              <label
                >Tu respuesta<select
                  [name]="original.id + 'state'"
                  [(ngModel)]="response.lines[i].state"
                >
                  <option value="disponible">Tengo la pieza</option>
                  <option value="no_disponible">No disponible</option>
                  <option value="necesito_datos">Necesito más datos</option>
                </select></label
              >
              @if (response.lines[i].state === 'disponible') {
                <label
                  >Completar desde mi inventario <small>Opcional</small
                  ><select
                    [name]="original.id + 'part'"
                    [(ngModel)]="response.lines[i].partId"
                    (ngModelChange)="usePart(i)"
                  >
                    <option [ngValue]="null">
                      Describir pieza sin publicación
                    </option>
                    @for (p of inventory(); track p.id) {
                      <option [value]="p.id">
                        {{ p.name }} · {{ p.part_number }} ·
                        {{ p.stock }} unidades
                      </option>
                    }
                  </select></label
                >
                <div class="form-grid">
                  <label
                    >Cantidad ofrecida<input
                      [name]="original.id + 'qty'"
                      type="number"
                      required
                      min="1"
                      [max]="original.data.quantity"
                      [(ngModel)]="response.lines[i].quantity" /></label
                  ><label
                    >Precio final por unidad en CLP<input
                      [name]="original.id + 'price'"
                      type="number"
                      required
                      min="1"
                      max="2000000000"
                      [(ngModel)]="response.lines[i].price" /></label
                  ><label
                    >Condición<select
                      [name]="original.id + 'condition'"
                      required
                      [(ngModel)]="response.lines[i].condition"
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
                    >Aplicación a este auto<select
                      [name]="original.id + 'fit'"
                      [(ngModel)]="response.lines[i].fitment"
                    >
                      <option value="por_confirmar">
                        Requiere confirmación
                      </option>
                      <option value="confirmada">
                        Confirmada por el negocio
                      </option>
                    </select></label
                  ><label class="span-2"
                    >Plazo de entrega o desmontaje<input
                      [name]="original.id + 'lead'"
                      required
                      maxlength="120"
                      [(ngModel)]="response.lines[i].leadTime"
                      placeholder="Lista para retirar hoy / desmontaje en dos días"
                  /></label>
                </div>
              }
              <label
                >{{
                  response.lines[i].state === 'necesito_datos'
                    ? '¿Qué dato necesitas?'
                    : 'Observaciones de esta pieza'
                }}<textarea
                  [name]="original.id + 'notes'"
                  maxlength="600"
                  [required]="response.lines[i].state === 'necesito_datos'"
                  [(ngModel)]="response.lines[i].notes"
                ></textarea>
              </label>
              <div class="photos">
                @for (photoId of response.lines[i].photoIds; track photoId) {
                  <auto-photo [id]="photoId" />
                }
              </div>
              <label class="file-label"
                >Adjuntar foto real de la unidad
                <small>Hasta tres por pieza</small
                ><input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  (change)="upload(i, $event)"
              /></label>
            </section>
          }
          <section class="panel">
            <h2>Condiciones de tu respuesta</h2>
            <div class="form-grid">
              <label
                >Vigencia en horas<input
                  name="validHours"
                  type="number"
                  min="1"
                  max="168"
                  required
                  [(ngModel)]="response.validHours" /></label
              ><label
                >Retiro o coordinación<input
                  name="pickup"
                  maxlength="400"
                  [(ngModel)]="response.pickup"
              /></label>
            </div>
            <label
              >Observaciones comerciales<textarea
                name="notes"
                maxlength="1200"
                [(ngModel)]="response.notes"
                placeholder="Condición, cargos de desmontaje incluidos y otras condiciones informadas"
              ></textarea></label
            ><label class="check"
              ><input
                name="extraCostsPending"
                type="checkbox"
                [(ngModel)]="response.extraCostsPending"
              />Hay cargos inevitables pendientes de confirmar</label
            >
            <div class="info-block">
              <strong>Revisa antes de enviar</strong>
              <p>
                {{ availableCount() }} de {{ r.lines.length }} líneas con una
                pieza ofrecida. Las demás mostrarán no disponibilidad o
                información pendiente.
              </p>
              <p>
                La respuesta tendrá una nueva versión. Actualizarla no cambia
                las versiones que ya recibió el comprador.
              </p>
            </div>
            <div class="actions">
              <button class="button" [disabled]="busy() || form.invalid">
                Enviar respuesta</button
              ><button
                class="button secondary"
                type="button"
                (click)="send(true)"
              >
                Guardar borrador privado
              </button>
            </div>
          </section>
        </fieldset>
      </form>
      @if (closed()) {
        <p class="alert">
          La consulta terminó. Puedes consultar tu respuesta, pero no enviar
          cambios.
        </p>
      }
    }
  </section>`,
})
export class ReplyPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  route = inject(ActivatedRoute);
  received = signal<any>(null);
  inventory = signal<any[]>([]);
  response: any = {
    lines: [],
    validHours: 48,
    notes: '',
    pickup: '',
    extraCostsPending: false,
    revision: 0,
  };
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async load() {
    await this.task(async () => {
      const r = await this.client.request(
        '/inbox/' + this.route.snapshot.paramMap.get('id'),
        'GET',
        undefined,
        true,
      );
      this.received.set(r);
      const inventory = await this.client.request(
        '/inventory',
        'GET',
        undefined,
        true,
      );
      this.inventory.set(inventory.parts);
      this.response = r.draft ||
        r.responses[0]?.data || {
          lines: r.lines.map((l: any) => ({
            lineId: l.id,
            state: 'necesito_datos',
            quantity: Math.min(1, l.data.quantity),
            price: null,
            condition: 'buen_estado',
            fitment: 'por_confirmar',
            leadTime: '',
            notes: '',
            photoIds: [],
            partId: null,
          })),
          validHours: 48,
          notes: '',
          pickup: inventory.store.profile.pickup || '',
          extraCostsPending: false,
        };
      this.response.revision = r.responses[0]?.revision || 0;
    });
  }
  closed() {
    const r = this.received();
    return (
      !r ||
      r.quote_state !== 'abierta' ||
      new Date(r.expires_at).getTime() <= Date.now()
    );
  }
  availableCount() {
    return this.response.lines.filter((l: any) => l.state === 'disponible')
      .length;
  }
  usePart(i: number) {
    const p = this.inventory().find(
      (p) => p.id === this.response.lines[i].partId,
    );
    if (p)
      Object.assign(this.response.lines[i], {
        price: p.price,
        condition: p.condition,
        quantity: Math.min(p.stock, this.received().lines[i].data.quantity),
        leadTime: p.details.leadTime || '',
        notes: p.description || '',
        fitment: 'por_confirmar',
      });
  }
  async send(draft: boolean) {
    await this.task(async () => {
      const result = await this.client.request(
        `/inbox/${this.received().id}/response`,
        'POST',
        { ...this.response, draft },
        true,
      );
      if (!draft) this.response.revision = result.revision;
      this.notice.set(
        draft
          ? 'Borrador privado guardado.'
          : 'Respuesta enviada. El comprador puede verla en su bandeja.',
      );
    });
  }
  async upload(i: number, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    await this.task(async () => {
      if (this.response.lines[i].photoIds.length >= 3)
        throw new Error('Máximo tres fotos por pieza.');
      const photo = await this.client.upload(
        'respuesta',
        this.received().id,
        file,
      );
      this.response.lines[i].photoIds.push(photo.id);
    });
    input.value = '';
  }
}
