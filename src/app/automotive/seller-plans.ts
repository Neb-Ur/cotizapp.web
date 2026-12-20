import { Component, Input, Output, EventEmitter } from '@angular/core';

export interface SellerPlan {
  id: string;
  name: string;
  activeLimit: number;
  monthlyClp: number;
  available: boolean;
  publicKey?: string;
  hosted?: boolean;
}
export interface SellerPlanUsage extends SellerPlan {
  activeCount: number;
}

export function remainingListings(plan: SellerPlanUsage) {
  return Math.max(0, plan.activeLimit - plan.activeCount);
}

export function listingLimitMessage(plan: SellerPlanUsage) {
  return `Tu plan ${plan.name} permite hasta ${plan.activeLimit} piezas activas. Pausa o marca como vendidas otras piezas, o guarda como borrador.`;
}

@Component({
  selector: 'seller-plans',
  standalone: true,
  template: `
    <div class="seller-plan-grid">
      @for (plan of plans; track plan.id) {
        <article
          class="seller-plan-card"
          [class.available-plan]="plan.available"
        >
          <span class="pill">{{
            manage && plan.id === currentPlanId
              ? 'Plan actual'
              : !plan.available
                ? 'Próximamente'
                : manage && subscription?.settlementPending && plan.id !== 'gratis'
                  ? 'En revisión'
                  : 'Disponible'
          }}</span>
          <h3>{{ plan.name }}</h3>
          <p class="seller-plan-price">
            {{ money(plan.monthlyClp) }} <small>/ mes</small>
          </p>
          <p>Hasta {{ moneyNumber(plan.activeLimit) }} piezas activas</p>
          @if (manage && plan.id !== 'gratis' && plan.available) {
            <button
              type="button"
              class="button secondary full"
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
        </article>
      }
    </div>
    <p class="muted">
      Precios de prueba del piloto. Crecimiento y Profesional corresponden a
      cobros mensuales mediante Mercado Pago, cuando esté habilitado. El cupo se
      amplía tras la confirmación del pago.
    </p>
    <p class="muted">
      Cada pieza publicada y disponible ocupa un cupo, aunque tenga varias
      unidades. Los borradores, pausadas, vendidas y archivadas no ocupan cupos.
    </p>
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
