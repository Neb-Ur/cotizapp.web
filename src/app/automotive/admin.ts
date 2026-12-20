import { storeStatusLabel } from './piece-fields';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule],
  styles: [
    `
      .summary,
      .plans,
      .metrics,
      .filters {
        display: grid;
        gap: 12px;
        margin: 16px 0;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
      }
      .summary {
        background: #102f40;
        color: white;
        padding: 22px;
        border-radius: 18px;
      }
      .summary strong,
      .metrics strong,
      .plans strong {
        display: block;
        font-size: 1.6rem;
        line-height: 1.4;
      }
      .summary small {
        color: #c9e2e6;
      }
      .metrics {
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      }
      .metrics button,
      .plans button {
        background: white;
        color: #183446;
        border: 1px solid #d5e1e5;
        padding: 16px;
        text-align: left;
        border-radius: 14px;
        cursor: pointer;
        font: inherit;
      }
      button[aria-pressed='true'],
      .metrics button:hover,
      .plans button:hover {
        background: #e4f7f3;
        border-color: #007867;
      }
      .plans span {
        display: block;
        color: #00685c;
      }
      .filters input,
      .filters select {
        min-width: 0;
        width: 100%;
        padding: 12px;
        background: white;
        border: 1px solid #bbcdd3;
        border-radius: 10px;
        font: inherit;
      }
      .billing {
        background: #f1f6f8;
        border-radius: 10px;
        padding: 12px;
        line-height: 1.7;
      }
      article {
        overflow-wrap: anywhere;
      }
      h2 {
        margin-top: 1.4rem;
      }
    `,
  ],
  template: `<section class="container section">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Administración de Trovio</span>
        <h1>Suscripciones y negocios</h1>
      </div>
      <button class="button secondary" [disabled]="busy()" (click)="load()">
        Actualizar
      </button>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (data(); as d) {
      <nav class="tabs">
        <button [class.active]="tab === 'stores'" (click)="tab = 'stores'">
          Negocios ({{ d.stores.length }})</button
        ><button [class.active]="tab === 'reports'" (click)="tab = 'reports'">
          Reportes y soporte
        </button>
      </nav>
      @if (tab === 'stores') {
        <div class="summary">
          <div>
            Suscriptores con acceso pagado<strong>{{ count('paid') }}</strong
            ><small>De {{ d.stores.length }} negocios</small>
          </div>
          <div>
            Valor mensual vigente<strong>{{ money(total()) }}</strong
            ><small>Incluye períodos pagados sin renovación</small>
          </div>
          <div>
            Cobros aprobados del mes<strong>{{
              money(total('collected'))
            }}</strong
            ><small>Sin reembolsos ni contracargos · Chile</small>
          </div>
        </div>
        <h2>Planes vigentes</h2>
        <div class="plans">
          @for (plan of plans; track plan) {
            <button
              [attr.aria-pressed]="filter === plan"
              (click)="choose(plan)"
            >
              {{ plan }}<strong>{{ count(plan) }}</strong
              ><span>{{ money(total('amount', plan)) }} al mes</span>
            </button>
          }
        </div>
        <h2>Estado de los negocios</h2>
        <div class="metrics">
          @for (item of categories; track item[0]) {
            <button
              [attr.aria-pressed]="filter === item[0]"
              (click)="choose(item[0])"
            >
              <strong>{{ count(item[0]) }}</strong>{{ item[1] }}
            </button>
          }
        </div>
        <p class="muted">
          Los vencimientos corresponden al fin del período pagado. Los enlaces
          caducados son solicitudes sin completar. Un negocio puede aparecer en
          varias categorías.
        </p>
        <div class="filters">
          <input
            aria-label="Buscar negocio"
            placeholder="Negocio, correo o comuna"
            [value]="search"
            (input)="search = $any($event.target).value"
          />
          <select
            aria-label="Filtrar negocios"
            [value]="filter"
            (change)="filter = $any($event.target).value"
          >
            <option value="">Todos los negocios</option>
            @for (plan of plans; track plan) {
              <option [value]="plan">{{ plan }}</option>
            }
            @for (item of categories; track item[0]) {
              <option [value]="item[0]">{{ item[1] }}</option>
            }
          </select>
          <button class="button secondary" (click)="filter = ''; search = ''">
            Limpiar filtros
          </button>
        </div>
        <p>
          {{ visible().length }} resultados · Actualizado
          {{ d.asOf | date: 'dd/MM/yyyy HH:mm' }}
        </p>
        @for (s of visible(); track s.id) {
          <article class="panel">
            <span class="pill">{{ statusLabel(s.auto_status) }}</span>
            <h2>{{ s.business_name }}</h2>
            <div class="billing">
              <strong
                >{{ s.billing.plan }} · {{ money(s.billing.amount) }} al
                mes</strong
              >
              @if (s.billing.requested) {
                <div>
                  {{ s.billing.requested }} ·
                  {{ states[s.billing.status] || 'Sin confirmar' }}
                  @if (s.billing.expired) {
                    · Enlace caducado
                  }
                  @if (s.billing.review) {
                    · En revisión
                  }
                </div>
              }
              @if (s.billing.until) {
                <div>
                  {{ s.billing.overdue ? 'Venció' : 'Pagado hasta' }}
                  {{ s.billing.until | date: 'dd/MM/yyyy HH:mm' }}
                </div>
              }
              @if (s.billing.next) {
                <div>
                  Próximo cobro {{ s.billing.next | date: 'dd/MM/yyyy' }}
                </div>
              }
              <div>
                Cobros aprobados del mes · {{ money(s.billing.collected) }}
              </div>
            </div>
            <p>
              {{ s.business_type }} · {{ s.commune }},
              {{ s.city || 'Santiago' }} · {{ s.public_phone }}
            </p>
            <p>
              Responsable: {{ s.auto_responsible_name || 'No informado' }} ·
              RUT: {{ s.auto_responsible_rut || 'No informado' }}
            </p>
            <p>
              Correo: {{ s.owner_email }} · Dirección:
              {{ s.auto_private.address }}
            </p>
            @if (s.auto_profile.link) {
              <a
                [href]="s.auto_profile.link"
                target="_blank"
                rel="noopener noreferrer"
                >Sitio o perfil del negocio</a
              >
            }
            @if (!s.auto_email_verified_at && !s.auto_verified_at) {
              <p class="alert">
                Pendiente de verificar correo. No está publicado.
              </p>
            }
            <div class="actions">
              @if (
                s.auto_status === 'suspendido' || s.auto_status === 'pausado'
              ) {
                <button
                  class="button secondary"
                  [disabled]="
                    busy() || (!s.auto_email_verified_at && !s.auto_verified_at)
                  "
                  (click)="changeStore(s, 'activo')"
                >
                  Habilitar negocio
                </button>
                @if (!s.auto_email_verified_at && !s.auto_verified_at) {
                  <button
                    class="button secondary"
                    [disabled]="busy()"
                    (click)="changeStore(s, 'pendiente_activacion')"
                  >
                    Desbloquear y esperar correo
                  </button>
                }
              } @else {
                <button
                  class="button secondary danger"
                  [disabled]="busy()"
                  (click)="changeStore(s, 'suspendido')"
                >
                  Deshabilitar negocio
                </button>
              }
            </div>
          </article>
        } @empty {
          <p class="empty">No hay negocios que coincidan con los filtros.</p>
        }
      }
      @if (tab === 'reports') {
        @for (report of d.reports; track report.id) {
          <article class="panel">
            <span class="pill">{{ report.state }}</span>
            <h3>{{ report.data.resource || 'Soporte' }}</h3>
            <p>{{ report.data.message }}</p>
            <p>
              {{ report.data.email }} ·
              {{ report.created_at | date: 'dd/MM/yyyy HH:mm' }}
            </p>
            @if (report.state !== 'resuelto') {
              <button class="button secondary" (click)="resolve(report.id)">
                Marcar resuelto
              </button>
            }
          </article>
        } @empty {
          <p class="empty">Sin reportes pendientes.</p>
        }
      }
    }
  </section>`,
})
export class AdminPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  data = signal<any>(null);
  tab = 'stores';
  filter = '';
  search = '';
  plans = ['Gratis', 'Crecimiento', 'Profesional'];
  states: Record<string, string> = {
    authorized: 'Autorizada',
    pending: 'Pendiente',
    creating: 'En proceso',
    paused: 'Pausada',
    cancelled: 'Cancelada',
  };
  categories = [
    ['paid', 'Suscriptores de pago'],
    ['soon', 'Vencen en 7 días'],
    ['overdue', 'Períodos vencidos'],
    ['expired', 'Enlaces caducados'],
    ['cancelled', 'Canceladas'],
    ['pending', 'Pendientes'],
    ['review', 'En revisión'],
    ['activo', 'Habilitados'],
    ['suspendido', 'Bloqueados'],
    ['pausado', 'Pausados'],
    ['pendiente_activacion', 'Por activar'],
    ['desarmaduria', 'Desarmadurías'],
    ['repuestera', 'Repuesteras'],
  ];
  choose(key: string) {
    this.filter = this.filter === key ? '' : key;
  }
  matches(s: any, key: string) {
    return (
      !key ||
      s.billing.plan === key ||
      s.auto_status === key ||
      s.business_type === key ||
      (key === 'paid' ? s.billing.amount > 0 : s.billing[key] === true)
    );
  }
  count(key: string) {
    return this.data().stores.filter((s: any) => this.matches(s, key)).length;
  }
  visible() {
    const q = this.search.trim().toLowerCase();
    return this.data().stores.filter(
      (s: any) =>
        this.matches(s, this.filter) &&
        [s.business_name, s.owner_email, s.commune]
          .join(' ')
          .toLowerCase()
          .includes(q),
    );
  }
  total(field = 'amount', plan = '') {
    return this.data().stores.reduce(
      (sum: number, s: any) =>
        sum + (!plan || s.billing.plan === plan ? s.billing[field] : 0),
      0,
    );
  }
  money(value: number) {
    return '$' + value.toLocaleString('es-CL') + ' CLP';
  }

  statusLabel = storeStatusLabel;
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async refresh() {
    this.data.set(await this.client.request('/admin', 'GET', undefined, true));
  }
  async load() {
    await this.task(() => this.refresh());
  }
  async changeStore(s: any, state: string) {
    const reason = prompt(
      s.business_name +
        ' · ' +
        this.statusLabel(state) +
        '\nEste cambio no modifica los cobros. Indica el motivo.',
    );
    if (!reason) return;
    await this.task(async () => {
      await this.client.request(
        '/admin/stores/' + s.id,
        'PUT',
        { state, reason },
        true,
      );
      await this.refresh();
      this.notice.set('Negocio actualizado y acción registrada.');
    });
  }
  async resolve(id: string) {
    await this.task(async () => {
      await this.client.request('/admin/reports/' + id, 'PATCH', {}, true);
      await this.refresh();
    });
  }
}
