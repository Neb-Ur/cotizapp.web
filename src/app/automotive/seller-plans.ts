import { Component, Input } from '@angular/core';

export interface SellerPlan {
  id: string;
  name: string;
  activeLimit: number;
  monthlyClp: number;
  available: boolean;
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
            plan.available ? 'Disponible' : 'Próximamente'
          }}</span>
          <h3>{{ plan.name }}</h3>
          <p class="seller-plan-price">
            {{ money(plan.monthlyClp) }} <small>/ mes</small>
          </p>
          <p>Hasta {{ moneyNumber(plan.activeLimit) }} piezas activas</p>
        </article>
      }
    </div>
    <p class="muted">
      Los precios de Crecimiento y Profesional son preliminares y deben
      validarse, incluido el IVA, antes de cobrar. Por ahora todas las cuentas
      usan Gratis.
    </p>
    <p class="muted">
      Cada pieza publicada y disponible ocupa un cupo, aunque tenga varias
      unidades. Los borradores, pausadas, vendidas y archivadas no ocupan cupos.
    </p>
  `,
})
export class SellerPlans {
  @Input({ required: true }) plans: readonly SellerPlan[] = [];
  moneyNumber(value: number) {
    return new Intl.NumberFormat('es-CL').format(value);
  }
  money(value: number) {
    return 'CLP ' + this.moneyNumber(value);
  }
}
