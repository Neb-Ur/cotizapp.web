import { branchManagementEnabled } from '../../../functions/src/automotive/seller-plans';
import { UpcomingAction } from './seller-plans';
import { PieceUsage } from './piece-usage';
import { TerritoryFields } from './territory-fields';
import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoClient } from './client';

@Component({
  standalone: true,
  imports: [UpcomingAction, PieceUsage, TerritoryFields, FormsModule],
  changeDetection: ChangeDetectionStrategy.Default,
  styles: [
    `
      :host {
        display: block;
        background: #f5f8f7;
        min-height: 75vh;
      }
      section {
        max-width: 1100px;
        margin: auto;
        padding: 28px 16px;
      }
      article,
      details {
        background: white;
        border: 1px solid #dae4df;
        border-radius: 14px;
        margin: 14px 0;
        padding: 18px;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        align-items: end;
      }
      label {
        display: grid;
        gap: 5px;
        font-size: 14px;
        font-weight: 600;
        flex: 1;
        min-width: 145px;
      }
      input,
      select {
        padding: 10px;
        border: 1px solid #b4c7bf;
        border-radius: 8px;
        background: white;
        color: inherit;
        min-width: 0;
        width: 100%;
      }
      button {
        background: #006854;
        color: white;
        padding: 11px 16px;
        border: none;
        border-radius: 9px;
        cursor: pointer;
      }
      button:disabled {
        opacity: 0.55;
      }
      summary {
        cursor: pointer;
        font-weight: bold;
      }
      .offer {
        padding: 16px 0;
        border-top: 1px solid #dae4df;
        margin: 12px 0;
      }
      small {
        display: block;
        margin: 8px 0;
      }
      fieldset {
        border: none;
        min-width: 0;
        margin: 0;
        padding: 0;
      }
    `,
  ],
  template: `<section>
    <h1>Sucursales</h1>
    @if (error) {
      <p class="alert error" role="alert">{{ error }}</p>
      <button (click)="start()">Actualizar datos</button>
    }
    @if (busy) {
      <p role="status">Cargando…</p>
    }
    @if (token && !signups) { <p role="status">Las invitaciones estarán disponibles próximamente.</p> }
    @if (token && signups) {
      <button (click)="accept()" [disabled]="busy">
        Aceptar invitación con {{ client.user()?.email }}
      </button>
    }
    @if (contexts.length) {
      <label
        >Empresa y sucursal<select
          [ngModel]="ctx"
          (ngModelChange)="select($event)"
        >
          @for (c of contexts; track c.branch_id) {
            <option [ngValue]="c">
              {{ c.business_name }} · {{ c.name }} · {{ c.role }}
            </option>
          }
        </select></label
      >
      <fieldset [disabled]="busy">
        @if (owner || ctx.role === 'encargado') {
          <article>
            <h2>Datos de contacto</h2>
            @if (owner) {
              @if (locations.length) {
                <p>Sucursales activas · {{ active }} de {{ locations[0].branchLimit }} incluidas en el plan</p>
              }
            }
            @if (owner && !signups) {
              <p>El administrador gestiona todas las sedes del negocio. Se contempla una persona adicional por sucursal.</p>
              <div class="row">
                <upcoming-action label="Agregar sucursal" />
                <upcoming-action label="Agregar persona por sucursal" />
              </div>
            }
            @for (b of locations; track b.id) {
              <details>
                <summary>
                  {{ b.name }} ·
                  {{
                    b.is_primary
                      ? 'Principal'
                      : b.status === 'active'
                        ? 'Activa'
                        : b.status === 'paused'
                          ? 'Pausada'
                          : 'Archivada'
                  }}
                </summary>
                <div class="row">
                  @if (b.slug === 'principal') {
                    <p>{{ b.name }} · {{ b.city }}, {{ b.commune }}.
                      Para cambiar el nombre o la dirección, <a href="/contacto">contacta a Trovio</a>.
                      Edita el teléfono y WhatsApp en el perfil del negocio.</p>
                  } @else {
                  <label
                    >Nombre<input [(ngModel)]="b.name" [disabled]="!owner"
                  /></label>
                  <territory-fields [model]="b" />
                  <label>Dirección<input [(ngModel)]="b.address" /></label>
                  <label
                    >Teléfono<input
                      type="tel"
                      placeholder="+56912345678"
                      [(ngModel)]="b.phone"
                  /></label>
                  <label
                    >WhatsApp<select [(ngModel)]="b.whatsapp_enabled">
                      <option [ngValue]="true">Habilitado</option>
                      <option [ngValue]="false">Deshabilitado</option>
                    </select></label
                  >
                  @if (b.whatsapp_enabled) {
                    <label
                      >Número WhatsApp<input
                        type="tel"
                        [(ngModel)]="b.whatsapp"
                    /></label>
                  }
                  }
                  <label>Horario<input [(ngModel)]="b.hours" /></label>
                  @if (owner && !b.is_primary) {
                    <label
                      >Estado<select [(ngModel)]="b.status">
                        <option value="active">Activa</option>
                        <option value="paused">Pausada</option>
                        <option value="archived">Archivada</option>
                      </select></label
                    >
                  }
                  <button (click)="saveBranch(b)">Guardar sede</button>
                  @if (
                    owner && b.id && !b.is_primary && b.status === 'active'
                  ) {
                    <button (click)="saveBranch(b, true)">
                      Hacer principal
                    </button>
                  }
                </div>
                <small
                  >{{ b.address }} · {{ b.commune }}, {{ b.city }},
                  {{ b.region }} · Tel. {{ b.phone }}
                  {{
                    b.whatsapp_enabled ? ' · WhatsApp ' + b.whatsapp : ''
                  }}</small
                >
              </details>
            }
            @if (owner && signups && active < locations[0]?.branchLimit && locations.at(-1)?.id) {
              <button (click)="add()">Agregar sucursal</button>
            }
          </article>
        }
        @if (owner) {
          <details [open]="showTeam">
            <summary>Equipo</summary>
            @if (signups) {
              <p>
                Elige los permisos de cada sede. El enlace vence en 48 horas y
                reemplaza al anterior.
              </p>
              <div class="row">
                <label>Correo<input type="email" [(ngModel)]="email" /></label>
                @for (b of locations; track b.id) {
                  @if (b.id && b.status === 'active') {
                    <label
                      >{{ b.name
                      }}<select [(ngModel)]="b.grant">
                        <option value="">Sin asignar</option>
                        <option>encargado</option>
                        <option>vendedor</option>
                        <option>analista</option>
                      </select></label
                    >
                  }
                }
                <button (click)="invite()">Crear invitación</button>
              </div>
              @if (link) {
                <label
                  >Copiar enlace privado<input
                    readonly
                    [value]="link"
                    (focus)="$any($event.target).select()"
                /></label>
              }
            }
            @for (m of team.members; track m) {
              <p>
                {{ m.email }} · {{ name(m.branch_id) }}
                <label
                  >Rol<select
                    [ngModel]="m.role"
                    (ngModelChange)="changeRole(m, $event)"
                  >
                    <option>encargado</option>
                    <option>vendedor</option>
                    <option>analista</option>
                  </select></label
                >
                <button (click)="remove(m)">Revocar acceso</button>
              </p>
            }
            @for (i of team.invites; track i.id) {
              <p>
                {{ i.email }}
                <button (click)="remove(i)">Cancelar invitación</button>
              </p>
            }
          </details>
        }
        @if (ctx.role !== 'vendedor') {
          <details>
            <summary>Estadísticas por sede</summary>
            <p>
              Los clics no equivalen a ventas. La tasa puede superar el 100 %.
            </p>
            <div class="row">
              <label>Desde<input type="date" [(ngModel)]="from" /></label
              ><label>Hasta<input type="date" [(ngModel)]="to" /></label>
            </div>
            @for (m of totals(); track m.id) {
              <p>
                {{ name(m.id) }} · {{ m.views }} vistas · {{ m.calls }} llamadas
                · {{ m.whatsapp }} WhatsApp ·
                {{
                  m.views
                    ? (((m.calls + m.whatsapp) * 100) / m.views).toFixed(1) +
                      ' %'
                    : 'Sin tasa'
                }}
              </p>
            } @empty {
              <p>Sin actividad.</p>
            }
          </details>
        }
        @if (ctx.role !== 'analista') {
          <h2>Inventario compartido</h2>
          <p>Busca la pieza antes de crearla. Cada ficha activa ocupa un solo cupo del negocio. Las demás sedes empiezan con cero unidades hasta que registren stock.</p>
          <button
            (click)="
              draft = { vehicle: {}, stock: 1, condition: 'buen_estado' }
            "
          >
            Nueva pieza en {{ ctx.name }}
          </button>
          @if (draft) {
            <article>
              <h3>
                {{ draft.id ? 'Editar ficha' : 'Agregar pieza' }} ·
                {{ ctx.name }}
              </h3>
              <div class="row">
                <label>Nombre<input [(ngModel)]="draft.name" /></label>
                <label>Código<input [(ngModel)]="draft.partNumber" /></label>
                <label
                  >Marca del auto<input [(ngModel)]="draft.vehicle.make"
                /></label>
                <label>Modelo<input [(ngModel)]="draft.vehicle.model" /></label>
                <label
                  >Año<input type="number" [(ngModel)]="draft.vehicle.year"
                /></label>
                @if (draft.condition !== 'nuevo') {
                  <piece-usage [(usage)]="draft.usage" />
                }
                <label
                  >Condición<select [(ngModel)]="draft.condition">
                    <option value="buen_estado">Buen estado</option>
                    <option value="nuevo">Nuevo</option>
                    <option value="con_detalles">Con detalles</option>
                    <option value="en_desarme">En desarme</option>
                    <option value="para_reparar">Para reparar</option>
                  </select></label
                >
                <label
                  >Descripción<input [(ngModel)]="draft.description"
                /></label>
                @if (!draft.id) {
                  <label
                    >Precio en CLP<input
                      type="number"
                      [(ngModel)]="draft.price"
                  /></label>
                  <label
                    >Cantidad<input
                      type="number"
                      min="1"
                      [(ngModel)]="draft.stock"
                  /></label>
                }
                <button (click)="saveDraft()">
                  {{ draft.id ? 'Guardar ficha' : 'Publicar' }}</button><button
                  (click)="draft = null"
                >
                  Cancelar
                </button>
              </div>
            </article>
          }

          <div class="row">
            <label
              >Nombre o código<input [(ngModel)]="q" (keyup.enter)="load()"
            /></label>
            @if (owner) {
              <label
                >Sucursal<select [(ngModel)]="location">
                  <option value="">Todas</option>
                  @for (b of locations; track b.id) {
                    @if (b.id) {
                      <option [value]="b.id">{{ b.name }}</option>
                    }
                  }
                </select></label
              >
            }
            <label
              >Estado<select [(ngModel)]="state">
                <option value="">Todos</option>
                <option>publicado</option>
                <option>pausado</option>
                <option>borrador</option>
                <option>archivado</option>
              </select></label
            >
            <button (click)="load()">Buscar</button>
          </div>
          @for (p of parts; track p.id) {
            <details>
              <summary>
                {{ p.name }} · {{ p.part_number }} · {{ units(p) }} unidades
              </summary>
              @if (p.origin_branch === ctx.branch_id) {
                <button (click)="edit(p)">Editar ficha</button>
              }
              @if (owner || p.origin_branch === ctx.branch_id) {
                <div class="row">
                  @for (photo of p.photos; track photo.id) {
                    <div>
                      <img
                        [src]="photo.url"
                        width="84"
                        alt="Foto de pieza"
                      /><button (click)="removePhoto(photo)">
                        Quitar foto
                      </button>
                    </div>
                  }
                  <label
                    >Agregar foto · {{p.photos?.length || 0}} subidas · {{p.photo_limit == null ? 'Sin límite de plan' : 'Disponibles: ' + remaining(p)}}<input
                      [disabled]="remaining(p) === 0"
                      type="file"
                      accept="image/*"
                      (change)="upload(p, $event)"
                  /></label>
                </div>
              }
              @if (owner) {
                <button (click)="feature(p)">
                  {{
                    p.featured_at ? 'Quitar destacado' : 'Destacar pieza'
                  }}</button><label
                  >Visibilidad general<select [(ngModel)]="p.globally_blocked">
                    <option [ngValue]="false">Según cada sede</option>
                    <option [ngValue]="true">Ocultar en todas</option>
                  </select></label
                >
                <label
                  >Precio general en CLP<input
                    type="number"
                    min="1"
                    [(ngModel)]="p.price"
                /></label>
                <small>Heredan el precio general {{ inherited(p) }}</small>
              }
              @for (o of p.rows; track o.branchId) {
                <div class="offer">
                  <strong>{{ name(o.branchId) }}</strong>
                  @if (!o.enabled) {
                    <button (click)="o.enabled = true">Registrar stock aquí</button>
                  } @else {
                    <div class="row">
                      <label
                        >Precio<select [(ngModel)]="o.priceMode">
                          <option value="inherit">Usar precio general</option>
                          <option value="fixed">Precio local</option>
                          <option value="quote">Consultar</option>
                        </select></label
                      >
                      @if (o.priceMode === 'fixed') {
                        <label
                          >Monto CLP<input
                            type="number"
                            min="1"
                            [(ngModel)]="o.priceOverrideClp"
                        /></label>
                      }
                      <label
                        >Unidades<input
                          type="number"
                          min="0"
                          max="99999"
                          [(ngModel)]="o.stock"
                      /></label>
                      <label
                        >Estado<select [(ngModel)]="o.state">
                          <option>publicado</option>
                          <option>pausado</option>
                          <option>borrador</option>
                          <option>archivado</option>
                        </select></label
                      >
                      @if (o.revision && o.stock > 0) {
                        <button (click)="sell(p, o)">Vender una unidad</button>
                      }
                    </div>
                  }
                </div>
              }
              <button (click)="save(p)">Guardar cambios</button>
            </details>
          } @empty {
            <p>No hay piezas en esta selección.</p>
          }
          @if (parts.length === 25) {
            <button (click)="load(parts.at(-1).id)">Siguiente página</button>
          }
        }
      </fieldset>
    } @else if (!busy && !token) {
      <p>No tienes sedes habilitadas para esta cuenta.</p>
    }
  </section>`,
})
export class BranchPage {
  showTeam = typeof window !== "undefined" && new URLSearchParams(location.search).get("seccion") === "team";
  readonly signups = branchManagementEnabled;
  client = inject(AutoClient);
  draft: any;
  edit(p: any) {
    this.draft = { ...p, partNumber: p.part_number, vehicle: { ...p.vehicle }, stock: 1 };
  }
  saveDraft() {
    return this.task(async () => {
      await this.api('parts', 'POST', { piece: this.draft });
      this.draft = null;
      this.q = '';
      await this.load();
    });
  }
  remaining(p: any) { return Math.max(0, (p.photo_limit ?? Infinity) - (p.photos?.length || 0)); }
  upload(p: any, event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file)
      void this.task(async () => {
        await this.client.upload('pieza', p.id, file);
        await this.load();
      });
  }
  removePhoto(photo: any) {
    if (confirm('¿Quitar esta foto de todas las sedes?'))
      void this.task(async () => {
        await this.client.request(
          '/media/' + photo.id,
          'DELETE',
          undefined,
          true,
        );
        await this.load();
      });
  }
  contexts: any[] = [];
  locations: any[] = [];
  parts: any[] = [];
  metrics: any[] = [];
  ctx: any;
  team: any = {};
  busy = false;
  error = '';
  email = '';
  link = '';
  location = '';
  state = '';
  q = '';
  from = '';
  to = '';
  token = '';
  version = 0;
  get owner() {
    return this.ctx?.role === 'central';
  }
  get active() {
    return this.locations.filter((b) => b.status === 'active').length;
  }
  get key() {
    return 'trovio.sede.' + this.client.user()?.uid;
  }
  ngOnInit() {
    if (typeof window !== 'undefined') {
      this.token = sessionStorage.getItem('trovio.invite') || '';
      void this.start();
    }
  }
  async task(fn: () => Promise<void>) {
    const v = ++this.version;
    this.busy = true;
    this.error = '';
    try {
      await fn();
    } catch (e: any) {
      if (v === this.version) {
        this.error = e.message;
        if (e.status === 403 || e.code === 'BRANCH_ACCESS') this.contexts = [];
      }
    } finally {
      if (v === this.version) this.busy = false;
    }
  }
  api(path: string, verb = 'GET', body: any = {}) {
    const base = {
      storeId: this.ctx?.id,
      branchId: this.ctx?.branch_id,
      ...body,
    };
    return this.client.request(
      '/inventory/' +
        path +
        (verb === 'GET' ? '?' + new URLSearchParams(base) : ''),
      verb,
      verb === 'GET' ? undefined : base,
      true,
    );
  }
  async start() {
    await this.task(async () => {
      await this.client.loadConfig();
      this.contexts = await this.client.request(
        '/inventory/contexts',
        'GET',
        undefined,
        true,
      );
      if (this.contexts.length)
        await this.select(
          this.contexts.find(
            (c) => c.branch_id === localStorage.getItem(this.key),
          ) || this.contexts[0],
        );
    });
  }
  async accept() {
    await this.task(async () => {
      await this.client.request(
        '/invites/accept',
        'POST',
        { token: this.token },
        true,
      );
      sessionStorage.removeItem('trovio.invite');
      this.token = '';
      await this.client.refreshProfile();
      await this.start();
    });
  }
  async select(c: any) {
    this.ctx = c;
    this.draft = null;
    localStorage.setItem(this.key, c.branch_id);
    this.locations = [];
    this.parts = [];
    this.metrics = [];
    this.team = {};
    this.location = this.state = this.link = this.email = this.q = '';
    await this.load();
  }
  async load(cursor = '') {
    await this.task(async () => {
      const v = this.version;
      const [locations, team, parts, metrics] = await Promise.all([
        this.api('branches'),
        this.owner ? this.api('members') : {},
        this.ctx.role === 'analista'
          ? []
          : this.api('stock', 'GET', {
              q: this.q,
              cursor,
              location: this.location,
              state: this.state,
            }),
        this.ctx.role === 'vendedor' ? [] : this.api('metrics'),
      ]);
      if (this.version !== v) return;
      this.locations = locations;
      this.team = team;
      this.metrics = metrics;
      this.parts = parts.map((p: any) => ({
        ...p,
        rows: locations
          .filter(
            (b: any) =>
              b.status === 'active' &&
              !b.suspended,
          )
          .map((b: any) => {
            const o = p.offers?.find((x: any) => x.branch_id === b.id);
            return {
              branchId: b.id,
              enabled: !!o,
              revision: o?.revision || 0,
              stock: o?.stock ?? 0,
              priceMode: o?.price_mode || 'inherit',
              priceOverrideClp: o?.price_override_clp,
              state: o?.state || 'publicado',
            };
          }),
      }));
    });
  }
  name(id: string) {
    return this.locations.find((b) => b.id === id)?.name || 'Sin sucursal';
  }
  totals() {
    const sums = new Map();
    for (const m of this.metrics) {
      if ((this.from && m.day < this.from) || (this.to && m.day > this.to))
        continue;
      const t = sums.get(m.branch_id) || {
        id: m.branch_id,
        views: 0,
        calls: 0,
        whatsapp: 0,
      };
      for (const k of ['views', 'calls', 'whatsapp']) t[k] += m[k];
      sums.set(m.branch_id, t);
    }
    return [...sums.values()];
  }
  add() {
    this.locations.push({
      name: 'Nueva sucursal',
      status: 'active',
      whatsapp_enabled: false,
    });
  }
  saveBranch(b: any, primary = false) {
    if (
      (primary || b.status !== 'active') &&
      !confirm(
        primary
          ? 'Solo ' +
              b.name +
              ' seguirá pública al volver al plan Gratis. ¿Continuar?'
          : '¿Ocultar las ofertas de ' + b.name + '?',
      )
    )
      return;
    return this.task(async () => {
      await this.api(
        'branches' + (b.id ? '/' + b.id : ''),
        b.id ? 'PATCH' : 'POST',
        { ...b, branchId: b.id, primary },
      );
      await this.start();
    });
  }
  invite() {
    return this.task(async () => {
      const r = await this.api('invites', 'POST', {
        email: this.email,
        roles: this.locations
          .filter((b) => b.grant)
          .map((b) => ({ branchId: b.id, role: b.grant })),
      });
      this.link = location.origin + '/sucursales#' + r.token;
      this.team = await this.api('members');
    });
  }
  changeRole(m: any, role: string) {
    return this.task(async () => {
      await this.api(
        'branches/' + m.branch_id + '/members/' + encodeURIComponent(m.user_id),
        'PATCH',
        { role },
      );
      await this.load();
    });
  }
  remove(m: any) {
    if (confirm('¿Revocar el acceso de ' + m.email + '?'))
      return this.task(async () => {
        await this.api(
          m.id
            ? 'invites/' + m.id
            : 'branches/' +
                m.branch_id +
                '/members/' +
                encodeURIComponent(m.user_id),
          'DELETE',
        );
        this.link = '';
        await this.load();
      });
    return;
  }
  units(p: any) {
    return p.rows.reduce((n: number, o: any) => n + (o.stock || 0), 0);
  }
  inherited(p: any) {
    return (
      p.rows
        .filter((o: any) => o.enabled && o.priceMode === 'inherit')
        .map((o: any) => this.name(o.branchId))
        .join(', ') || 'ninguna sede'
    );
  }
  feature(p: any) {
    return this.task(async () => {
      await this.api('parts/' + p.id + '/featured', 'PUT', {
        enabled: !p.featured_at,
      });
      await this.load();
    });
  }
  save(p: any) {
    const offers = p.rows
      .filter((o: any) => {
        if (!o.enabled) return false;
        const before = p.offers?.find((v: any) => v.branch_id === o.branchId);
        return (
          !before ||
          before.stock !== o.stock ||
          before.state !== o.state ||
          before.price_mode !== o.priceMode ||
          (o.priceMode === 'fixed' &&
            before.price_override_clp !== o.priceOverrideClp)
        );
      })
      .map((o: any) => ({
        ...o,
        priceOverrideClp: o.priceMode === 'fixed' ? o.priceOverrideClp : null,
      }));
    if (!offers.length && !this.owner) return;
    if (
      !confirm(
        '¿Guardar ' +
          p.name +
          ' en ' +
          (offers.length
            ? offers.map((o: any) => this.name(o.branchId)).join(', ')
            : 'la ficha general') +
          '?',
      )
    )
      return;
    return this.task(async () => {
      await this.api('parts/' + p.id + '/offers', 'PATCH', {
        revision: p.revision,
        ...(this.owner ? { price: p.price, blocked: p.globally_blocked } : {}),
        offers,
      });
      await this.load();
    });
  }
  sell(p: any, o: any) {
    if (
      !confirm(
        '¿Descontar una unidad de ' +
          p.name +
          ' en ' +
          this.name(o.branchId) +
          '?',
      )
    )
      return;
    return this.task(async () => {
      await this.api(
        'parts/' + p.id + '/offers/' + o.branchId + '/movements',
        'POST',
        {
          revision: o.revision,
          requestId: crypto.randomUUID(),
          reason: 'venta',
          delta: -1,
        },
      );
      await this.load();
    });
  }
}
