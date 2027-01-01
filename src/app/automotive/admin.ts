import { UiIcon } from './ui-icon';
import {ExternalAdmin} from './external-admin';
import { CustomerRatings } from './customer-ratings';
import { FormsModule } from '@angular/forms';
import { states as verificationStates, methods } from './verification';
import { ReviewPanel } from './review-panel';
import { pageLabels } from './traffic-pages';
import { storeStatusLabel } from './piece-fields';
import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AutoClient, slug } from './client';
import { AsyncPage } from './shared';

type TrafficDay = { day: string; views: number; visitors: number };
type Month = { key: string; label: string; amount: number; count: number };
@Component({
  standalone: true,
  imports: [UiIcon, ExternalAdmin, RouterLink, CommonModule, FormsModule, ReviewPanel, CustomerRatings],
  styleUrl: './admin.scss',
  template: `<section class="container section">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Administración de Trovio</span>
        <h1>
          {{ titles[tab] }}
        </h1>
        @if (data(); as report) {
          <small
            >Actualizado
            {{
              (tab === 'support' ? supportTime() : tab === 'traffic' ? trafficTime() : report.asOf)
                | date: 'dd/MM/yyyy HH:mm'
            }}</small
          >
        }
      </div>
      <a class="button secondary" routerLink="/admin/visibilidad"><tv-icon name="shop" /> Visibilidad de tiendas</a>
      <a class="button" routerLink="/admin/publicar"><tv-icon name="plus" /> Gestionar productos indexados</a>
      <button
        *ngIf="tab !== 'verification' && tab !== 'external'"
        class="button secondary"
        [disabled]="busy()"
        (click)="load()"
      >
        Actualizar
      </button>
    </div>
    @if (busy() && !data()) {
      <div role="status" class="panel">
        <p>Cargando resumen de administración…</p>
        <div class="card-grid" aria-hidden="true">
          @for (n of [1,2,3]; track n) { <div class="skeleton-block detail-contact-skeleton"></div> }
        </div>
      </div>
    }
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (data(); as d) {
      <nav class="tabs" aria-label="Administración">
        <button
          [class.active]="tab === 'dashboard'"
          (click)="tab = 'dashboard'"
        >
          Resumen
        </button>
        <button [class.active]="tab === 'stores'" (click)="tab = 'stores'">
          Negocios ({{ d.stores.length }})</button
        ><button [class.active]="tab === 'reports'" (click)="tab = 'reports'; load()">
          Reportes @if(pendingReports()){ ({{pendingReports()}}) }
        </button>
        <button [class.active]="tab === 'ratings'" [disabled]="busy()" (click)="tab='ratings'">Reseñas ({{data()?.pendingRatings || 0}})</button>
        <button [class.active]="tab === 'support'" [disabled]="busy()" (click)="openSupport()">
          Soporte ({{ pendingSupport() }})
        </button>
        <button
          [class.active]="tab === 'traffic'"
          [disabled]="busy()"
          (click)="openTraffic()"
        >
          Visitas
        </button>
        <button [class.active]="tab === 'verification'" (click)="review('')">
          Verificación de negocios ({{ d.pendingReviews ?? 0 }})
          @if (d.submissionAlerts) {
            · {{ d.submissionAlerts }} avisos de envío por confirmar
          }
        </button>
        <button [class.active]="tab==='external'" (click)="tab='external'">Tiendas indexadas</button>
      </nav>
      @if(tab==='external'){<external-admin />}
      @if (tab === 'verification') {
        <review-panel [search]="reviewCode" (updated)="load()" />
      }
      @if (tab === 'traffic') {
        @if (traffic(); as stats) {
          <div class="summary visit-totals">
            @for (period of stats.totals; track period.kind) {
              <div>
                <span>{{ periods[period.kind] }}</span>
                <strong>{{ format(period.views) }} vistas</strong>
                <small>{{ format(period.visitors) }} IP únicas</small>
              </div>
            }
          </div>
          <small class="traffic-note"
            >Solo visitas con permiso de analítica. Una IP puede representar a
            varias personas y una persona puede usar varias IP. Semana desde el
            lunes y mes calendario, según la hora de Santiago.</small
          >
          <section class="box trends">
            <div class="barhead">
              <h2>Evolución diaria</h2>
              <select
                aria-label="Período de visitas"
                [value]="days"
                (change)="days = +$any($event.target).value; chosenDay = ''"
              >
                <option value="7">Últimos 7 días</option>
                <option value="30">Últimos 30 días</option>
              </select>
            </div>
            @let rows = stats.series.slice(-days);
            @let point = selectedDay(rows);
            @let max = highest(rows);
            <div class="barhead">
              <div class="reading" aria-live="polite">
                <small>{{ point.day | date: 'dd/MM/yyyy' }}</small>
                <strong
                  >{{ format(point[field]) }}
                  {{ field === 'views' ? 'vistas' : 'IP únicas' }}</strong
                >
              </div>
              <div class="switch">
                <button
                  [attr.aria-pressed]="field === 'views'"
                  (click)="field = 'views'"
                >
                  Vistas
                </button>
                <button
                  [attr.aria-pressed]="field === 'visitors'"
                  (click)="field = 'visitors'"
                >
                  IP únicas
                </button>
              </div>
            </div>
            <div class="plot" role="group" aria-label="Visitas por día">
              @for (row of rows; track row.day) {
                <button
                  class="column"
                  [attr.aria-pressed]="row.day === point.day"
                  [attr.aria-label]="
                    row.day +
                    ' · ' +
                    row.views +
                    ' vistas · ' +
                    row.visitors +
                    ' IP únicas'
                  "
                  (click)="chosenDay = row.day"
                  (focus)="chosenDay = row.day"
                >
                  <span class="rail"
                    ><i
                      [class.nonzero]="row[field] > 0"
                      [style.height.%]="max ? (row[field] * 100) / max : 0"
                    ></i
                  ></span>
                  <span>{{
                    days === 7
                      ? (row.day | date: 'dd/MM')
                      : $index % 5 === 1
                        ? (row.day | date: 'dd')
                        : ' '
                  }}</span>
                </button>
              }
              @if (!max) {
                <small class="no-data"
                  >Sin visitas registradas en este período</small
                >
              }
            </div>
          </section>
          <div class="charts rankings">
            @for (group of ['pages', 'parts']; track group) {
              <section class="box">
                <h2>
                  {{
                    group === 'pages'
                      ? 'Páginas más vistas'
                      : 'Repuestos más vistos'
                  }}
                </h2>
                <small>Vistas de los últimos 30 días</small>
                @for (item of stats[group]; track $index) {
                  <div class="rank">
                    <span>{{ $index + 1 }}</span>
                    <div>
                      {{ group === 'pages' ? labels[item.page] : item.name }}
                      @if (item.store) {
                        <small>{{ item.store }}</small>
                      }
                    </div>
                    <strong>{{ format(item.views) }}</strong>
                  </div>
                } @empty {
                  <p>Sin visitas registradas.</p>
                }
              </section>
            }
          </div>
        } @else if (busy()) {
          <p role="status">Cargando visitas…</p>
        }
      }

      @if (tab === 'dashboard') {
        <section class="support-alert" aria-live="polite">
          <div>
            <h2>Soporte</h2>
            <span>{{ pendingSupport() }} {{ pendingSupport() === 1 ? 'mensaje pendiente' : 'mensajes pendientes' }}</span>
          </div>
          <button class="button secondary" [disabled]="busy()" (click)="openSupport()">Abrir bandeja</button>
        </section>
        <div class="summary">
          <div>
            <span>Negocios</span><strong>{{ d.stores.length }}</strong
            ><small
              >{{ count('activo') }}
              {{ count('activo') === 1 ? 'habilitado' : 'habilitados' }}</small
            >
          </div>
          <div>
            <span>Suscriptores de pago</span><strong>{{ count('paid') }}</strong
            ><small>{{ percent(count('paid')) }} del total</small>
          </div>
          <div>
            <span>Valor mensual vigente</span
            ><strong>{{ money(total()) }}</strong
            ><small>Incluye planes sin renovación</small>
          </div>
          <div>
            <span>Cobrado este mes</span
            ><strong>{{ money(total('collected')) }}</strong
            ><small
              >{{ d.series?.at(-1)?.count || 0 }}
              {{
                d.series?.at(-1)?.count === 1
                  ? 'cobro aprobado'
                  : 'cobros aprobados'
              }}</small
            >
          </div>
        </div>
        <div class="charts">
          <section class="box">
            <div class="barhead">
              <h2>Cobros aprobados</h2>
              <select
                aria-label="Período del gráfico"
                [value]="range"
                (change)="
                  range = +$any($event.target).value; selectedMonth = ''
                "
              >
                <option value="3">3 meses</option>
                <option value="6">6 meses</option>
                <option value="12">12 meses</option>
              </select>
            </div>
            <div class="barhead">
              @if (current(); as m) {
                <div class="reading" aria-live="polite">
                  <small>{{ m.label }}</small><strong>{{
                    metric === 'amount'
                      ? money(m.amount)
                      : m.count + (m.count === 1 ? ' cobro' : ' cobros')
                  }}</strong>
                </div>
              }
              <div class="switch">
                <button
                  [attr.aria-pressed]="metric === 'amount'"
                  (click)="metric = 'amount'"
                >
                  Monto
                </button>
                <button
                  [attr.aria-pressed]="metric === 'count'"
                  (click)="metric = 'count'"
                >
                  Cantidad
                </button>
              </div>
            </div>
            @if (peak()) {
              <small class="scale"
                >Máximo del período ·
                {{ metric === 'amount' ? money(peak()) : peak() }}</small
              >
            }
            <div class="plot" role="group" aria-label="Cobros por mes">
              @for (m of months(); track m.key) {
                <button
                  class="column"
                  [attr.aria-pressed]="current()?.key === m.key"
                  [attr.aria-label]="
                    m.label +
                    ' · ' +
                    money(m.amount) +
                    ' · ' +
                    m.count +
                    ' cobros'
                  "
                  [title]="
                    m.label +
                    ' · ' +
                    money(m.amount) +
                    ' · ' +
                    m.count +
                    ' cobros'
                  "
                  (click)="selectedMonth = m.key"
                >
                  <span class="rail"
                    ><i
                      [style.height.%]="height(m)"
                      [class.nonzero]="m[metric] > 0"
                    ></i
                  ></span>
                  <span>{{ m.label.slice(0, 3) }}</span>
                </button>
              }
              @if (!peak()) {
                <small class="no-data"
                  >Sin cobros aprobados en este período</small
                >
              }
            </div>
            <small
              >Por fecha de débito en Chile. Se excluyen reembolsos y
              contracargos. El mes actual sigue en curso.</small
            >
          </section>
          <section class="box">
            <h2>Distribución por plan</h2>
            <div
              class="ring"
              [style.background]="ring()"
              role="img"
              [attr.aria-label]="percent(count('paid')) + ' con plan de pago'"
            >
              <div>
                <strong>{{ percent(count('paid')) }}</strong><small
                  >de pago</small
                >
              </div>
            </div>
            <div class="plans">
              @for (plan of plans; track plan; let i = $index) {
                <button
                  [attr.aria-pressed]="filter === plan"
                  (click)="choose(plan)"
                >
                  <i [style.background]="colors[i]"></i><span>{{ plan }}</span>
                  <strong>{{ count(plan) }}</strong><small>{{
                    money(total('amount', plan))
                  }}</small>
                </button>
              }
            </div>
            <small>Negocios y valor mensual por plan vigente.</small>
          </section>
        </div>
        <div class="charts ops">
          <section class="box">
            <h2>Seguimiento de suscripciones</h2>
            <div class="metrics">
              @for (item of categories.slice(1, 7); track item[0]) {
                <button
                  [attr.aria-pressed]="filter === item[0]"
                  (click)="choose(item[0])"
                >
                  <strong [class.warn]="count(item[0]) > 0">{{
                    count(item[0])
                  }}</strong>{{ item[1] }}
                </button>
              }
            </div>
            <small
              >Los vencimientos indican el fin del período pagado. Los enlaces
              caducados corresponden a solicitudes sin completar.</small
            >
          </section>
          <section class="box">
            <h2>Estado de los negocios</h2>
            @for (
              item of categories.slice(7, 11);
              track item[0];
              let i = $index
            ) {
              <button
                class="progress"
                [attr.aria-pressed]="filter === item[0]"
                (click)="choose(item[0])"
              >
                <span>{{ item[1] }}</span><strong>{{ count(item[0]) }}</strong>
                <span class="track"
                  ><i
                    [style.background]="statusColors[i]"
                    [style.width.%]="share(count(item[0]))"
                  ></i
                ></span>
              </button>
            }
          </section>
        </div>
      }
      @if (tab === 'stores') {
        @let results = visible();
        <section class="store">
          <div class="filters" [class.expanded]="filtersOpen">
            <label class="query"
              >Buscar negocio
              <input
                type="search"
                placeholder="Nombre, RUT, contacto o código"
                [(ngModel)]="search"
                (ngModelChange)="resetPage()"
              />
            </label>
            <button class="filter-toggle" [attr.aria-expanded]="filtersOpen" (click)="filtersOpen=!filtersOpen">{{filtersOpen ? 'Cerrar filtros' : 'Filtros'}} {{account || verification || plan || region || kind ? '· Activos' : ''}}</button>
            <label
              >Cuenta
              <select [(ngModel)]="account" (ngModelChange)="resetPage()">
                <option value="">Todas</option>
                @for (item of categories.slice(7, 11); track item[0]) {
                  <option [value]="item[0]">{{ item[1] }}</option>
                }
              </select>
            </label>
            <label
              >Verificación
              <select [(ngModel)]="verification" (ngModelChange)="resetPage()">
                <option value="">Todos los estados</option>
                @for (item of verificationStates | keyvalue; track item.key) {
                  @if (item.key !== 'invalidado') {
                    <option [value]="item.key">{{ item.value }}</option>
                  }
                }
              </select>
            </label>
            <label
              >Plan
              <select [(ngModel)]="plan" (ngModelChange)="resetPage()">
                <option value="">Todos</option>
                @for (p of plans; track p) {
                  <option [value]="p">{{ p }}</option>
                }
              </select>
            </label>
            <label
              >Suscripción
              <select [(ngModel)]="filter" (ngModelChange)="resetPage()">
                <option value="">Todas</option>
                @for (item of categories.slice(0, 7); track item[0]) {
                  <option [value]="item[0]">{{ item[1] }}</option>
                }
              </select>
            </label>
            <label
              >Región
              <select [(ngModel)]="region" (ngModelChange)="resetPage()">
                <option value="">Todas</option>
                @for (r of regions; track r) {
                  <option [value]="r">{{ r }}</option>
                }
              </select>
            </label>
            <label
              >Tipo de negocio
              <select [(ngModel)]="kind" (ngModelChange)="resetPage()">
                <option value="">Todos</option>
                @for (item of categories.slice(11); track item[0]) {
                  <option [value]="item[0]">{{ item[1] }}</option>
                }
              </select>
            </label>
            <button class="button secondary" (click)="clear()">
              Limpiar filtros
            </button>
          </div>
          <div class="barhead results">
            <strong aria-live="polite"
              >{{ results.length }} de {{ d.stores.length }}
              {{ d.stores.length === 1 ? 'negocio' : 'negocios' }}</strong
            >
            <button (click)="descending = !descending; resetPage()">
              Nombre {{ descending ? 'Z–A ↓' : 'A–Z ↑' }}
            </button>
          </div>
          <table class="business-table" aria-label="Directorio de negocios">
            <thead>
              <tr>
                <th>Negocio</th>
                <th>Plan</th>
                <th>Cuenta</th>
                <th>Verificación</th>
                <th>Último código</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              @for (
                s of results.slice(page * size, (page + 1) * size);
                track s.id
              ) {
                <tr class="business-row" [class.selected]="selected === s.id">
                  <td>
                    <strong>{{ s.business_name }}</strong><small
                      >{{ s.commune || s.city }} ·
                      {{
                        s.business_type === 'desarmaduria'
                          ? 'Desarmaduría'
                          : s.business_type === 'otros'
                            ? 'Otros'
                            : 'Repuestera'
                      }}</small
                    >
                  </td>
                  <td data-name="Plan">
                    {{ s.billing.plan
                    }}<small>{{ money(s.billing.amount) }} / mes</small>
                  </td>
                  <td data-name="Cuenta">
                    <span
                      class="pill"
                      [class.blocked]="s.auto_status === 'suspendido'"
                      >{{ statusLabel(s.auto_status) }}</span
                    >
                  </td>
                  <td data-name="Verificación">
                    {{ verificationStates[s.verificationStatus] }}
                  </td>
                  <td data-name="Último código">
                    @if (s.lastReview; as r) {
                      <button
                        class="code"
                        [attr.aria-label]="'Ver solicitud ' + r.code"
                        (click)="review(r.code)"
                      >
                        {{ r.code }}
                      </button>
                      <small>{{
                        r.status === 'verificado' || r.status === 'invalidado'
                          ? 'Histórico'
                          : verificationStates[r.status]
                      }}</small>
                    } @else {
                      <small>Sin solicitud</small>
                    }
                  </td>
                  <td data-name="Acciones">
                    <button class="more" aria-haspopup="dialog" [attr.aria-label]="'Acciones de ' + s.business_name" (click)="menu.showModal()"><svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true" fill="currentColor"><circle cx="3" cy="8" r="2"/><circle cx="11" cy="8" r="2"/><circle cx="19" cy="8" r="2"/></svg></button>
                    <dialog #menu class="store-menu" [attr.aria-label]="s.business_name">
                      <header><strong>{{s.business_name}}</strong><button aria-label="Cerrar menú" (click)="menu.close()">×</button></header>
                      @if (s.auto_status === 'activo') {
                        <a [routerLink]="['/negocios',s.id,slug(s.business_name)]">Ver negocio ↗</a>
                      }
                      <button (click)="menu.close();selected = selected === s.id ? '' : s.id">{{selected === s.id ? 'Cerrar detalles' : 'Detalles'}}</button>
                      @if (s.lastReview; as r) {
                        <button (click)="menu.close();review(r.code)">Revisar verificación · {{r.code}}</button>
                      } @else { <small>Sin solicitud de verificación</small> }
                      @if (s.business_type === 'desarmaduria' && !s.founder && s.auto_status === 'activo') {
                        <button [disabled]="busy()" (click)="menu.close();setFounder(s,true)">Asignar Fundador</button>
                      } @else if (s.founder) {
                        <button [disabled]="busy()" (click)="menu.close();setFounder(s,false)">Retirar Fundador</button>
                      }
                      @if (s.auto_status === 'suspendido' || s.auto_status === 'pausado') {
                        <button [disabled]="busy()" (click)="menu.close();changeStore(s,s.auto_email_verified_at || s.auto_verified_at ? 'activo' : 'pendiente_activacion')">{{s.auto_status === 'pausado' ? 'Reactivar' : 'Desbloquear'}}</button>
                      } @else {
                        <button class="danger" [disabled]="busy()" (click)="menu.close();changeStore(s,'suspendido')">Bloquear negocio</button>
                      }
                    </dialog>
                  </td>
                </tr>
                @if (selected === s.id) {
                  <tr>
                    <td colspan="6">
                      <div class="inside">
                        <button class="text-link" (click)="selected=''">Cerrar</button>
                        <p>{{s.billing.plan}} · {{money(s.billing.amount)}} / mes</p>
                        @if (s.lastReview; as r) {
                          <p>
                            {{ methods[r.method] }} · {{ r.code }} ·
                            {{ verificationStates[r.status] }}
                            @if (
                              r.status === 'esperando' || r.status === 'avisado'
                            ) {
                              · Vence
                              {{ r.expiresAt | date: 'dd/MM/yyyy HH:mm' }}
                            }
                          </p>
                        }
                        @if (s.branches?.length) {
                          <div>
                            <strong
                              >{{ activeBranches(s) }} sedes activas ·
                              {{ s.member_count }} empleados</strong
                            >
                            @for (b of s.branches; track b.id) {
                              <p>
                                {{ b.name }}
                                <button
                                  class="button secondary"
                                  (click)="moderate(s, b)"
                                >
                                  {{
                                    b.suspended
                                      ? 'Quitar suspensión'
                                      : 'Suspender sede'
                                  }}
                                </button>
                              </p>
                            }
                          </div>
                        }
                        <div class="billing">
                          <strong
                            >{{ s.billing.plan }} ·
                            {{ money(s.billing.amount) }} al mes</strong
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
                              {{
                                s.billing.overdue ? 'Venció' : 'Pagado hasta'
                              }}
                              {{ s.billing.until | date: 'dd/MM/yyyy HH:mm' }}
                            </div>
                          }
                          @if (s.billing.next) {
                            <div>
                              Próximo cobro
                              {{ s.billing.next | date: 'dd/MM/yyyy' }}
                            </div>
                          }
                          <div>
                            Cobros aprobados del mes ·
                            {{ money(s.billing.collected) }}
                          </div>
                        </div>
                        <p>
                          {{ s.business_type }} · {{ s.commune }},
                          {{ s.city }} · {{ s.region }} · {{ s.public_phone }}
                        </p>
                        <p>
                          Responsable:
                          {{ s.auto_responsible_name || 'No informado' }} · RUT:
                          {{ s.auto_responsible_rut || 'No informado' }}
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
                            s.auto_status === 'suspendido' ||
                            s.auto_status === 'pausado'
                          ) {
                            <button
                              class="button secondary"
                              [disabled]="
                                busy() ||
                                (!s.auto_email_verified_at &&
                                  !s.auto_verified_at)
                              "
                              (click)="changeStore(s, 'activo')"
                            >
                              Habilitar negocio
                            </button>
                            @if (
                              !s.auto_email_verified_at && !s.auto_verified_at
                            ) {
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
                      </div>
                    </td>
                  </tr>
                }
              } @empty {
                <tr>
                  <td colspan="6" class="empty">
                    No hay negocios que coincidan con los filtros.
                  </td>
                </tr>
              }
            </tbody>
          </table>
          @if (results.length > size) {
            <div class="barhead results">
              <button
                [disabled]="!page"
                (click)="page = page - 1; selected = ''"
              >
                Anterior
              </button>
              Página {{ page + 1 }} de {{ ceil(results.length / size) }}
              <button
                [disabled]="(page + 1) * size >= results.length"
                (click)="page = page + 1; selected = ''"
              >
                Siguiente
              </button>
            </div>
          }
        </section>
      }
      @if (tab === 'ratings') {<customer-ratings scope="admin" />}
      @if (tab === 'support') {
        <form class="support-tools" (ngSubmit)="filterSupport()">
          <label>Estado
            <select [(ngModel)]="supportState" name="state" (change)="filterSupport()" [disabled]="busy()">
              <option value="recibido">Pendientes</option>
              <option value="resuelto">Resueltos</option>
            </select>
          </label>
          <label>Buscar mensajes
            <input type="search" name="needle" [(ngModel)]="supportSearch" maxlength="100"
              placeholder="Referencia, nombre, correo o motivo" />
          </label>
          <button class="button secondary" [disabled]="busy()">Buscar</button>
        </form>
        @if (inbox(); as box) {
          @for (item of box.items; track item.id) {
            <article class="panel support-message">
              <small>Referencia {{ item.id.slice(0,8).toUpperCase() }} · {{ item.created_at | date:'dd/MM/yyyy HH:mm' }}</small>
              <h2>{{ item.data.topic || 'Consulta general' }}</h2>
              <div><b>{{ item.data.name }}</b> · {{ item.data.email }}</div>
              <p>{{ item.data.message }}</p>
              <div class="support-actions">
                <a class="button secondary" [href]="replyUrl(item)">Responder por correo</a>
                <button class="button secondary" [disabled]="busy()" (click)="changeTicket(item)">
                  {{ item.state === 'resuelto' ? 'Reabrir' : 'Marcar resuelto' }}
                </button>
              </div>
            </article>
          } @empty {
            <p class="empty">No hay mensajes para este filtro.</p>
          }
          @if (supportPage > 1 || box.more) {
            <nav class="support-actions" aria-label="Páginas de soporte">
              <button class="button secondary" [disabled]="busy() || supportPage===1" (click)="pageSupport(-1)">Anterior</button>
              <span>Página {{ supportPage }}</span>
              <button class="button secondary" [disabled]="busy() || !box.more" (click)="pageSupport(1)">Siguiente</button>
            </nav>
          }
        }
      }
      @if (tab === 'reports') {
        <dialog #viewer aria-label="Evidencia privada" style="width:min(94vw,900px);max-height:90dvh;border:0;border-radius:16px" (close)="photos.set([])">
          <button class="button secondary" style="position:sticky;top:0" (click)="viewer.close()">Cerrar fotos</button>
          @for(photo of photos();track $index){
            <img style="display:block;width:100%;margin-top:12px" [src]="'data:image/webp;base64,'+photo" [alt]="'Evidencia '+($index+1)" />
          }
        </dialog>
        @for (report of d.reports; track report.id) {
          <article class="panel">
            <span class="pill">{{ report.state }}</span>
            @if(report.data.kind==='fraud'){
              <h3>Posible estafa · {{report.data.storeName}}</h3>
              <p><a [href]="report.data.resource" target="_blank" rel="noopener">{{report.data.title}} ↗</a> · {{report.store_status || 'Negocio no disponible'}}</p>
              @if(report.data.photoCount){
                <button class="button secondary" [disabled]="busy()" (click)="showEvidence(report.id,viewer)">Ver fotos ({{report.data.photoCount}})</button>
              }
              @if(report.state!=='resuelto' && report.store_status && report.store_status!=='suspendido'){
                <button class="button" [disabled]="busy()" (click)="suspendReported(report)">Suspender negocio</button>
              }
            } @else {
              <h3>{{ report.data.resource || 'Soporte' }}</h3>
            }
            <p>@if(report.data.name){ {{report.data.name}} · } {{report.data.message}}</p>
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
export class AdminPage extends AsyncPage implements OnInit, OnDestroy {
  client = inject(AutoClient);
  data = signal<any>(null);
  tab = 'dashboard';
  titles: Record<string, string> = {
    external: 'Tiendas indexadas',
    dashboard: 'Resumen general',
    stores: 'Directorio de negocios',
    traffic: 'Visitas al sitio',
    reports: 'Reportes',
    support: 'Mensajes de soporte',
    ratings: 'Reseñas de clientes',
    verification: 'Verificación de negocios',
  };
  pendingSupport = signal(0);
  supportTime = signal<Date | null>(null);
  inbox = signal<any>(null);
  supportPage = 1;
  supportState = 'recibido';
  supportSearch = '';
  private supportQuery = '';
  private timer?: number;
  private supportVersion = 0;
  ngOnDestroy() {
    if (this.timer) window.clearInterval(this.timer);
    this.supportVersion++;
  }
  replyUrl(item: any) {
    return 'mailto:' + encodeURIComponent(item.data.email).replace('%40', '@') +
      '?subject=' + encodeURIComponent('Trovio · Solicitud ' + item.id.slice(0,8).toUpperCase());
  }
  openSupport() {
    this.tab = 'support';
    this.supportState = 'recibido';
    this.supportSearch = '';
    this.filterSupport();
  }
  filterSupport() {
    this.supportQuery = this.supportSearch.trim();
    this.supportPage = 1;
    this.pageSupport(0);
  }
  pageSupport(delta: number) {
    this.supportPage += delta;
    this.inbox.set(null);
    void this.task(() => this.refreshSupport());
  }
  async refreshSupport() {
    const version = ++this.supportVersion;
    const full = this.tab === 'support';
    const params = full ? new URLSearchParams({
      state:this.supportState, q:this.supportQuery, page:String(this.supportPage)
    }).toString() : 'summary=1';
    const box = await this.client.request('/admin/support?'+params,'GET',undefined,true);
    if (version !== this.supportVersion) return;
    this.pendingSupport.set(box.pending);
    if (full) {
      if (!box.items.length && this.supportPage>1) {
        this.supportPage--;
        await this.refreshSupport();
        return;
      }
      this.inbox.set(box);
      this.supportTime.set(new Date());
    }
  }
  changeTicket(item: any) {
    void this.task(async () => {
      const state = item.state === 'resuelto' ? 'recibido' : 'resuelto';
      await this.client.request('/admin/support/'+item.id,'PATCH',{state},true);
      await this.refreshSupport();
      this.notice.set(state === 'resuelto' ? 'Solicitud resuelta.' : 'Solicitud reabierta.');
    });
  }
  slug = slug;
  filtersOpen = false;
  reviewCode = '';
  review(code: string) {
    this.notice.set('');
    this.reviewCode = code;
    window.scrollTo(0, 0);
    this.tab = 'verification';
  }
  verificationStates = verificationStates;
  methods = methods;
  regions: string[] = [];
  account = '';
  verification = '';
  plan = '';
  kind = '';
  region = '';
  selected = '';
  page = 0;
  size = 20;
  ceil = Math.ceil;
  descending = false;
  resetPage() {
    this.page = 0;
    this.selected = '';
  }
  clear() {
    this.account =
      this.verification =
      this.plan =
      this.region =
      this.kind =
      this.filter =
      this.search =
        '';
    this.resetPage();
  }
  traffic = signal<any>(null);
  trafficTime = signal<Date | null>(null);
  days = 7;
  chosenDay = '';
  field: 'views' | 'visitors' = 'views';
  labels = pageLabels;
  periods: Record<string, string> = {
    day: 'Hoy',
    week: 'Esta semana',
    month: 'Este mes',
  };
  format(n: number) {
    return n.toLocaleString('es-CL');
  }
  selectedDay(rows: TrafficDay[]) {
    return rows.find((r) => r.day === this.chosenDay) || rows[rows.length - 1];
  }
  highest(rows: TrafficDay[]) {
    return Math.max(0, ...rows.map((r) => r[this.field]));
  }
  async openTraffic() {
    this.tab = 'traffic';
    await this.task(async () => {
      this.traffic.set(
        await this.client.request('/admin/traffic', 'GET', undefined, true),
      );
      this.trafficTime.set(new Date());
    });
  }
  filter = '';
  colors = ['#cedde4', '#069479', '#405abe'];
  statusColors = ['#069479', '#c45d47', '#d6a042', '#688499'];
  range = 6;
  metric: 'amount' | 'count' = 'amount';
  selectedMonth = '';
  months(): Month[] {
    return this.data().series?.slice(-this.range) ?? [];
  }
  current() {
    return (
      this.months().find((m) => m.key === this.selectedMonth) ??
      this.months().at(-1)
    );
  }
  peak() {
    return Math.max(0, ...this.months().map((m) => m[this.metric]));
  }
  height(m: Month) {
    return (100 * m[this.metric]) / (this.peak() || 1);
  }
  share(n: number) {
    return (100 * n) / (this.data().stores.length || 1);
  }
  percent(n: number) {
    return (
      this.share(n).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' %'
    );
  }
  ring() {
    if (!this.data().stores.length) return '#e8eef1';
    const first = this.share(this.count(this.plans[0]));
    const second = first + this.share(this.count(this.plans[1]));
    return (
      'conic-gradient(' +
      this.colors[0] +
      ' 0 ' +
      first +
      '%, ' +
      this.colors[1] +
      ' ' +
      first +
      '% ' +
      second +
      '%, ' +
      this.colors[2] +
      ' ' +
      second +
      '% 100%)'
    );
  }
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
    ['otros', 'Otros'],
  ];
  choose(key: string) {
    this.clear();
    if (this.plans.includes(key)) this.plan = key;
    else if (this.categories.slice(7, 11).some((c) => c[0] === key))
      this.account = key;
    else this.filter = key;
    this.tab = 'stores';
    window.scrollTo(0, 0);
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
  normalize(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[. +()-]/g, '');
  }
  visible(): any[] {
    const q = this.normalize(this.search.trim());
    const rows = this.data().stores.filter(
      (s: any) =>
        (!this.account || s.auto_status === this.account) &&
        (!this.plan || s.billing.plan === this.plan) &&
        (!this.verification || s.verificationStatus === this.verification) &&
        (!this.kind || s.business_type === this.kind) &&
        (!this.region || s.region === this.region) &&
        this.matches(s, this.filter) &&
        (!q ||
          this.normalize(
            [
              s.business_name,
              s.owner_email,
              s.commune,
              s.city,
              s.region,
              s.auto_responsible_name,
              s.auto_responsible_rut,
              s.public_phone,
              s.auto_profile.whatsapp,
              s.lastReview?.code,
            ].join('|'),
          ).includes(q)),
    );
    return this.descending ? rows.reverse() : rows;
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
    if (typeof window === 'undefined') return;
    void this.load();
    this.timer = window.setInterval(() => {
      if (!document.hidden && this.data() && !this.busy() && ['dashboard','support'].includes(this.tab)) {
        void this.refreshSupport().catch(() => { /* Keep last successful reading. */ });
      }
    },60000);
  }
  async refresh() {
    const data = await this.client.request('/admin', 'GET', undefined, true);
    this.data.set(data);
    this.supportVersion++;
    this.pendingSupport.set(data.support?.pending ?? 0);
    this.regions = Array.from(
      new Set<string>(data.stores.map((s: any) => s.region).filter(Boolean)),
    ).sort();
    if (this.page * this.size >= this.visible().length) this.resetPage();
  }
  async load() {
    if (this.tab === 'support') return this.task(() => this.refreshSupport());
    if (this.tab === 'traffic') return this.openTraffic();
    await this.task(() => this.refresh());
  }
  activeBranches(s: any) {
    return s.branches.filter((b: any) => b.active).length;
  }
  async moderate(s: any, b: any) {
    const reason = prompt('Indica el motivo del cambio en ' + b.name);
    if (!reason) return;
    await this.task(async () => {
      await this.client.request(
        '/admin/stores/' + s.id,
        'PUT',
        { branchId: b.id, suspended: !b.suspended, reason },
        true,
      );
      await this.refresh();
    });
  }
  async setFounder(s: any, founder: boolean) {
    const reason = prompt(founder ? 'Asignar plan Fundador gratuito y permanente a ' + s.business_name + '. Indica el motivo.' : 'Retirar Fundador de ' + s.business_name + '. Se ocultarán los excedentes del plan Gratis, sin borrar inventario. Indica el motivo.');
    if (!reason?.trim()) return;
    await this.task(async()=>{
      await this.client.request('/admin/stores/'+s.id,'PUT',{founder,reason},true);
      await this.refresh();
      this.notice.set(founder?'Plan Fundador asignado. El negocio recibirá su bienvenida.':'Plan Fundador retirado.');
    });
  }
  async changeStore(s: any, state: string) {
    const reason = prompt(
      s.business_name +
        ' · ' +
        this.statusLabel(state) +
        (state === 'suspendido'
          ? '\nSe retirará la verificación y se ocultarán las publicaciones. El negocio verá el motivo. Omite datos de quien denuncia.'
          : state === 'pendiente_activacion'
            ? '\nDeberá confirmar el correo y completar la verificación.'
            : '\nEl desbloqueo no concede la verificación.') +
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
  photos=signal<string[]>([]);
  pendingReports(){
    return this.data()?.reports?.filter((r:any)=>r.state==='recibido').length || 0;
  }
  async showEvidence(id:string,viewer:HTMLDialogElement){
    await this.task(async()=>{
      this.photos.set(await this.client.request('/admin/reports/'+id+'/evidence','GET',undefined,true));
      viewer.showModal();
    });
  }
  suspendReported(report:any){
    return this.changeStore({id:report.data.storeId,business_name:report.data.storeName},'suspendido');
  }
  async resolve(id: string) {
    await this.task(async () => {
      await this.client.request('/admin/reports/' + id, 'PATCH', {}, true);
      await this.refresh();
    });
  }
}
