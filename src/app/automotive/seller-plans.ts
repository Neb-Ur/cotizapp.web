import { Component, Input, Output, EventEmitter, signal } from '@angular/core';

export interface SellerPlan {
  id: string;
  name: string;
  activeLimit: number | null;
  photoLimit?: number;
  featuredLimit?: number;
  homepage?: boolean;
  statsDays?: number;
  advancedStats?: boolean;
  monthlyClp: number;
  available: boolean;
  publicKey?: string;
  hosted?: boolean;
}
export interface SellerPlanUsage extends SellerPlan {
  activeCount: number;
}

export function remainingListings(plan: SellerPlanUsage) {
  return plan.activeLimit === null
    ? Infinity
    : Math.max(0, plan.activeLimit - plan.activeCount);
}

export function listingLimitMessage(plan: SellerPlanUsage) {
  return `Tu plan ${plan.name} permite hasta ${plan.activeLimit} piezas activas. Pausa o marca como vendidas otras piezas, o guarda como borrador.`;
}

@Component({
  selector: 'seller-plans',
  standalone: true,
  styles: [
    `
      .plan-options {
        display: grid;
        gap: 6px;
        align-items: start;
      }
      .plan-options .seller-plan-card {
        display: block;
        padding: 0;
        border-radius: 12px;
      }
      .plan-options .current-plan {
        background: #effaf6;
      }
      .plan-options details {
        padding: 0;
        margin: 0;
      }
      .plan-options summary {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 12px;
        font-size: 14px;
        cursor: pointer;
        line-height: 1.35;
      }
      .plan-options summary::-webkit-details-marker {
        display: none;
      }
      .plan-options summary span {
        flex: 1;
      }
      .plan-options summary small {
        display: block;
        color: #506876;
        font-weight: 500;
        font-size: 12px;
      }
      .plan-options summary strong {
        font-variant-numeric: tabular-nums;
      }
      .plan-options summary::after {
        content: '';
        width: 7px;
        height: 7px;
        border: solid #007660;
        border-width: 0 2px 2px 0;
        transform: rotate(45deg);
        margin: -4px 3px 0 3px;
      }
      .plan-options details[open] summary::after {
        transform: rotate(225deg);
        margin-top: 4px;
      }
      .plan-options .benefits {
        margin: 0 12px 10px;
        font-size: 13px;
      }
      .plan-options .button {
        margin: 0 12px 12px;
        width: calc(100% - 24px);
        min-height: 44px;
      }
      @media (min-width: 1000px) {
        .plan-options {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        .plan-options summary {
          padding: 15px;
          font-size: 16px;
        }
      }
    `,
    '.benefits { margin:0 0 18px; padding-left:18px; line-height:1.65; font-size:14px } .benefits li::marker { color:#00816a }',
  ],
  template: `
    @if (manage) {
      <div class="plan-options">
        @for (plan of plans; track plan.id) {
          <article
            class="seller-plan-card"
            [class.current-plan]="plan.id === currentPlanId"
          >
            <details name="plan-details">
              <summary>
                <span
                  ><b>{{ plan.name }}</b>
                  <small
                    >{{
                      plan.activeLimit === null
                        ? 'Sin límite'
                        : moneyNumber(plan.activeLimit) + ' piezas'
                    }}
                    @if (plan.id === currentPlanId) {
                      · Actual
                    } @else if (!plan.available) {
                      · Próximamente
                    } @else if (
                      subscription?.settlementPending && plan.id !== 'gratis'
                    ) {
                      · En revisión
                    }
                  </small>
                </span>
                <strong>{{
                  plan.monthlyClp ? '$' + moneyNumber(plan.monthlyClp) : '$0'
                }}</strong>
              </summary>
              <ul class="benefits">
                @if (plan.photoLimit) {
                  <li>
                    {{ plan.photoLimit }}
                    {{ plan.photoLimit === 1 ? 'foto' : 'fotos' }} por pieza
                  </li>
                }
                @if (plan.featuredLimit) {
                  <li>{{ plan.featuredLimit }} destacados</li>
                }
                @if (plan.homepage) {
                  <li>Rotación en portada</li>
                }
                @if (plan.statsDays) {
                  <li>
                    Estadísticas
                    {{ plan.advancedStats ? 'por pieza' : 'generales' }} ·
                    {{ plan.statsDays }} días
                  </li>
                }
              </ul>
              @if (manage && plan.id !== 'gratis' && plan.available) {
                <button
                  type="button"
                  class="button small"
                  [disabled]="disabled || !selectable(plan.id)"
                  (click)="choose.emit(plan)"
                >
                  {{
                    subscription?.planId === plan.id &&
                    subscription?.status === 'pending'
                      ? 'Continuar pago'
                      : subscription?.planId === plan.id &&
                          subscription?.status === 'cancelled' &&
                          selectable(plan.id)
                        ? 'Reintentar pago'
                        : 'Contratar plan'
                  }}
                </button>
              }
            </details>
          </article>
        }
      </div>
    } @else {
      <section
        class="plan-carousel"
        aria-label="Planes para vendedores"
        aria-roledescription="carrusel"
        (keydown.arrowleft)="
          move(trackEl, active() - 1); $event.preventDefault()
        "
        (keydown.arrowright)="
          move(trackEl, active() + 1); $event.preventDefault()
        "
      >
        <div
          #trackEl
          class="seller-plan-grid"
          tabindex="0"
          aria-label="Usa las flechas para recorrer los planes"
          (scroll)="sync(trackEl)"
        >
          @for (plan of plans; track plan.id) {
            <article
              class="seller-plan-card"
              aria-roledescription="diapositiva"
              [attr.aria-label]="
                plan.name + ', ' + ($index + 1) + ' de ' + plans.length
              "
              [class.available-plan]="plan.available"
            >
              <span class="pill">{{
                plan.available ? 'Disponible' : 'Próximamente'
              }}</span>
              <h3>{{ plan.name }}</h3>
              <p class="seller-plan-price">
                {{ money(plan.monthlyClp) }} <small>/ mes</small>
              </p>
              @if (plan.activeLimit === null) {
                <p>Piezas sin límite comercial</p>
              } @else {
                <p>Hasta {{ moneyNumber(plan.activeLimit) }} piezas activas</p>
              }
              @if (plan.photoLimit) {
                <ul class="benefits">
                  <li>
                    {{ plan.photoLimit }}
                    {{ plan.photoLimit === 1 ? 'foto' : 'fotos' }} por pieza
                  </li>
                  @if (plan.featuredLimit) {
                    <li>{{ plan.featuredLimit }} publicaciones destacadas</li>
                  }
                  @if (plan.homepage) {
                    <li>Rotación de destacados en portada</li>
                  }
                  <li>
                    Estadísticas
                    {{
                      plan.advancedStats ? 'por pieza y gráficos' : 'generales'
                    }}
                    · {{ plan.statsDays }} días
                  </li>
                </ul>
              }
            </article>
          }
        </div>
        @if (plans.length > 1) {
          <div class="plan-nav">
            <button
              type="button"
              class="arrow"
              aria-label="Plan anterior"
              (click)="move(trackEl, active() - 1)"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <div class="steps">
              @for (plan of plans; track plan.id) {
                <button
                  type="button"
                  [attr.aria-label]="'Ver plan ' + plan.name"
                  [attr.aria-pressed]="$index === active()"
                  (click)="move(trackEl, $index)"
                ></button>
              }
            </div>
            <span aria-live="polite" aria-atomic="true"
              >{{ active() + 1 }} de {{ plans.length }}</span
            >
            <button
              type="button"
              class="arrow"
              aria-label="Plan siguiente"
              (click)="move(trackEl, active() + 1)"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        }
      </section>
      <p class="muted">
        Precios de lanzamiento. Crecimiento y Profesional se cobran cada mes
        mediante Mercado Pago. El cupo se amplía tras la confirmación del pago.
      </p>
      <p class="muted">
        Cada pieza publicada y disponible ocupa un cupo, aunque tenga varias
        unidades. Los borradores, pausadas, vendidas y archivadas no ocupan
        cupos.
      </p>
    }
  `,
})
export class SellerPlans {
  @Input({ required: true }) plans: readonly SellerPlan[] = [];
  @Input() manage = false;
  @Input() disabled = false;
  @Input() currentPlanId = 'gratis';
  @Input() subscription: {
    planId: string;
    status: string;
    settlementPending?: boolean;
  } | null = null;
  @Output() choose = new EventEmitter<SellerPlan>();
  active = signal(0);
  move(track: HTMLElement, index: number) {
    const count = this.plans.length;
    if (count < 2) return;
    if (track.contains(document.activeElement))
      track.focus({ preventScroll: true });
    const target = (index + count) % count;
    track.scrollTo({ left: target * track.clientWidth });
  }
  sync(track: HTMLElement) {
    if (track.clientWidth)
      this.active.set(
        Math.max(
          0,
          Math.min(
            this.plans.length - 1,
            Math.round(track.scrollLeft / track.clientWidth),
          ),
        ),
      );
  }
  selectable(planId: string) {
    return (
      !this.subscription ||
      (this.subscription.status === 'cancelled' &&
        !this.subscription.settlementPending &&
        this.currentPlanId === 'gratis') ||
      (this.subscription.planId === planId &&
        this.subscription.status === 'pending' &&
        this.plans.some((p) => p.id === planId && (!p.publicKey || p.hosted)))
    );
  }
  moneyNumber(value: number) {
    return new Intl.NumberFormat('es-CL').format(value);
  }
  money(value: number) {
    return 'CLP ' + this.moneyNumber(value);
  }
}
