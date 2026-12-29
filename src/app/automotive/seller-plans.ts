import { searchWeight } from '../../../functions/src/automotive/seller-plans';
import {
  HostListener,
  Component,
  Input,
  Output,
  EventEmitter,
} from '@angular/core';

@Component({
  selector: 'upcoming-action',
  template: `<button type="button" disabled title="Esta función estará disponible próximamente">
    <span aria-hidden="true">ⓘ</span> {{ label }} <small>Próximamente</small>
  </button>`,
  styles: `
    :host { display: inline-flex; max-width: 100%; }
    button:disabled { display: inline-flex; align-items: center; flex-wrap: wrap; gap: .4rem;
      padding: .5rem .7rem; border: 1px dashed #aebcc5; border-radius: 6px; background: #f5f7f8;
      color: #455664; font: inherit; font-size: .875rem; cursor: not-allowed; opacity: 1; }
    span { font-size: 1.1rem; }
    small { font-weight: 600; color: #32665f; }
  `,
})
export class UpcomingAction {
  @Input({required:true}) label = '';
}

export interface SellerPlan {
  id: string;
  name: string;
  activeLimit: number | null;
  branchLimit?: number;
  donorLimit?: number | null;
  photoLimit?: number | null;
  featuredLimit?: number | null;
  earlyAccess?: boolean;
  team?: boolean;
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
  donorCount?: number;
  linkedCount?: number;
}

export function remainingListings(plan: SellerPlanUsage) {
  return plan.activeLimit === null
    ? Infinity
    : Math.max(0, plan.activeLimit - plan.activeCount);
}

export function listingLimitMessage(plan: SellerPlanUsage) {
  return `Tu plan ${plan.name} permite hasta ${plan.activeLimit} piezas sueltas activas. Pausa o marca como vendidas otras piezas, o guarda como borrador.`;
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
      :host {
        display: block;
        min-width: 0;
      }
      .plan-nav {
        display: none;
      }
      @media (min-width: 900px) {
        .plan-nav {
          display: flex;
          gap: 8px;
          justify-content: flex-end;
          margin: 0 0 10px;
        }
        .plan-nav button {
          min-height: 40px;
          padding: 4px 14px;
          font-size: 22px;
        }
        .plan-options .seller-plan-card {
          background: white;
          border: 1px solid #bfdbd4;
          scroll-snap-align: start;
        }
        .plan-options .current-plan {
          border: 2px solid #00816a;
          background: #effaf6;
        }
        .plan-options summary {
          flex-wrap: wrap;
        }
        .plan-options summary::after {
          display: none;
        }
        .plan-options summary {
          cursor: grab;
        }
        .plan-options summary strong {
          font-size: 22px;
        }
        .plan-options summary span {
          width: 100%;
        }

        .plan-options {
          cursor: grab;
          user-select: none;
          grid-auto-flow: column;
          grid-auto-columns: clamp(230px, 38%, 320px);
          overflow-x: auto;
          scroll-snap-type: x mandatory;
          align-items: stretch;
          padding-bottom: 12px;
        }
        .plan-options.dragging {
          cursor: grabbing;
          scroll-snap-type: none;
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
    <div class="plan-nav">
      <button
        type="button"
        class="button secondary"
        aria-label="Plan anterior"
        (click)="slide(rail, -1)"
      >
        ←</button
      ><button
        type="button"
        class="button secondary"
        aria-label="Plan siguiente"
        (click)="slide(rail, 1)"
      >
        →
      </button>
    </div>
    <div
      class="plan-options"
      #rail
      (pointerdown)="startDrag($event, rail)"
      (pointermove)="drag($event, rail)"
      (lostpointercapture)="rail.classList.remove('dragging')"
      tabindex="0"
      role="region"
      aria-label="Planes mensuales"
    >
      @for (plan of plans; track plan.id) {
        <article
          class="seller-plan-card"
          [attr.aria-current]="plan.id === currentPlanId ? 'true' : null"
          [class.current-plan]="plan.id === currentPlanId"
        >
          <details
            [attr.name]="desktop ? null : 'plan-details'"
            [open]="desktop"
          >
            <summary
              (click)="desktop ? $event.preventDefault() : true"
              [attr.tabindex]="desktop ? -1 : null"
            >
              <span
                ><b>{{ plan.name }}</b>
                <small
                  >{{
                    plan.activeLimit === null
                      ? 'Sin límite'
                      : moneyNumber(plan.activeLimit) + ' piezas sueltas'
                  }}
                  @if (plan.branchLimit) { · {{ plan.branchLimit }} {{ plan.branchLimit === 1 ? 'sucursal' : 'sucursales' }} }
                  @if (plan.donorLimit != null) { · {{ plan.donorLimit }} autos en desarme }
                  @if (plan.id === currentPlanId) {
                    · Seleccionado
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
              @if (unverified && plan.id !== 'gratis') {
                <li><strong>La verificación es gratuita y opcional. Contratar un plan no otorga el sello.</strong></li>
              }
              @if (plan.photoLimit) {
                <li>
                  {{ plan.photoLimit }}
                  {{ plan.photoLimit === 1 ? 'foto' : 'fotos' }} por pieza
                </li>
              }
              @if (plan.featuredLimit) {
                <li>{{ plan.featuredLimit }} destacados</li>
              }
              <li>Peso en la rotación de búsqueda · {{ searchWeight(plan.id) }} (sin posición garantizada)</li>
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
            @if (plan.id !== 'gratis' && plan.available) {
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
      <ng-content />
    </div>
  `,
})
export class SellerPlans {
  readonly searchWeight = searchWeight;
  @Input({ required: true }) plans: readonly SellerPlan[] = [];
  @Input() unverified = false;
  @Input() disabled = false;
  @Input() currentPlanId = 'gratis';
  @Input() subscription: {
    planId: string;
    status: string;
    settlementPending?: boolean;
  } | null = null;
  @Output() choose = new EventEmitter<SellerPlan>();
  desktop = typeof window !== 'undefined' && window.innerWidth >= 900;
  @HostListener('window:resize') resize() {
    this.desktop = window.innerWidth >= 900;
  }
  private origin = 0;
  startDrag(event: PointerEvent, rail: HTMLElement) {
    if (
      !this.desktop ||
      event.pointerType !== 'mouse' ||
      event.button !== 0 ||
      (event.target as Element).closest('button,a,.business-access')
    )
      return;
    this.origin = event.clientX + rail.scrollLeft;
    rail.classList.add('dragging');
    rail.setPointerCapture(event.pointerId);
  }
  drag(event: PointerEvent, rail: HTMLElement) {
    if (
      rail.hasPointerCapture(event.pointerId) &&
      rail.classList.contains('dragging')
    )
      rail.scrollLeft = this.origin - event.clientX;
  }
  slide(rail: HTMLElement, direction: number) {
    rail.scrollBy({
      left:
        direction *
        ((rail.firstElementChild?.getBoundingClientRect().width || 240) + 10),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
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
}
