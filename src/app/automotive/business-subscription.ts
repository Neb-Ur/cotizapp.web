import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  inject,
  input,
  Input,
  signal,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoClient } from './client';
import { AsyncPage } from './shared';
import { SubscriptionCard } from './subscription-card';
import {
  SellerPlans,
  SellerPlan,
  SellerPlanUsage,
  remainingListings,
  listingLimitMessage,
} from './seller-plans';

@Component({
  selector: 'app-business-subscription',
  standalone: true,
  imports: [CommonModule, FormsModule, SellerPlans, SubscriptionCard],
  template: `
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (busy()) {
      <p role="status">Actualizando suscripción…</p>
    }
    @let d = data();
    @if (d.sellerPlan; as plan) {
      <section
        class="panel seller-plan-usage"
        aria-label="Cupo de publicaciones"
      >
        <h2>Plan {{ plan.name }}</h2>
        <p>
          <strong
            >{{ plan.activeCount }} de {{ plan.activeLimit }} piezas
            activas</strong
          >
          · {{ remainingListings(plan) }} disponibles
        </p>
        @if (!remainingListings(plan)) {
          <p class="alert">{{ listingLimitMessage(plan) }}</p>
        }
        @if (d.subscription; as subscription) {
          <p>
            @if (subscription.expiredAt && plan.id === 'gratis') {
              La solicitud venció después de 30 minutos sin autorización. Sigues
              con el plan Gratis.
            } @else {
              Suscripción {{ subscriptionStatus(subscription.status) }}.
            }
            @if (subscription.status === 'pending') {
              @if (planAvailable(subscription.planId)) {
                Falta autorizar el medio de pago en Mercado Pago. Si no lo
                autorizas en 30 minutos, la solicitud vencerá automáticamente.
              } @else {
                El pago de este plan está temporalmente deshabilitado. Puedes
                actualizar el estado o cancelar la solicitud.
              }
            }
            @if (
              subscription.status === 'authorized' && !subscription.paidUntil
            ) {
              El cupo se activa al confirmar el cobro.
            }
            @if (
              subscription.nextPayment && subscription.status === 'authorized'
            ) {
              Próximo cobro previsto el
              {{ subscription.nextPayment | date: 'dd/MM/yyyy' }}.
            }
            @if (subscription.paymentState === 'rejected') {
              Cobro rechazado. Revisa el medio de pago en Mercado Pago antes del
              próximo intento.
            }
            @if (
              subscription.paymentState === 'refunded' ||
              subscription.paymentState === 'charged_back'
            ) {
              Cobro revertido. Revisa la vigencia del plan.
            }
            @if (subscription.paymentState === 'partial') {
              Reembolso parcial en revisión. Se conserva el período ya
              confirmado.
            }
            @if (subscription.settlementPending && plan.id === 'gratis') {
              Estamos comprobando si hubo cobros en Mercado Pago. La revisión es
              automática y puede tardar varios minutos. Si el bloqueo continúa,
              contacta a soporte.
            }
            @if (subscription.reviewRequired) {
              Tu solicitud requiere revisión de soporte. No vuelvas a pagar
              mientras la verificamos.
            } @else if (subscription.status === 'creating') {
              Estamos verificando tu solicitud. Si no cambia, contacta a soporte
              antes de volver a contratar.
            }
            @if (subscription.paidUntil) {
              Cupo pagado hasta
              {{ subscription.paidUntil | date: 'dd/MM/yyyy' }}.
            }
          </p>
          <div class="actions">
            <button
              class="button secondary"
              [disabled]="busy()"
              (click)="updateBilling()"
            >
              Actualizar estado del pago
            </button>
            @if (subscription.status !== 'cancelled') {
              <button
                class="text-link"
                [disabled]="busy()"
                (click)="cancelBilling()"
              >
                {{
                  ['pending', 'creating'].includes(subscription.status)
                    ? 'Cancelar solicitud'
                    : 'Cancelar renovación'
                }}
              </button>
            }
          </div>
        }
        @if (
          d.subscription &&
          d.subscription.status !== 'pending' &&
          (d.subscription.status !== 'cancelled' || plan.id !== 'gratis')
        ) {
          <p class="muted">
            Para cambiar de plan, cancela la renovación y espera a que termine
            el período pagado. Tus piezas se conservan.
          </p>
        }
        <h3>Planes y cupos</h3>
        @if (client.config()?.sellerPlans; as plans) {
          <seller-plans
            [plans]="plans"
            [manage]="true"
            [disabled]="!canEdit()"
            [currentPlanId]="plan.id"
            [subscription]="d.subscription || null"
            (choose)="selectBilling($event)"
          />
        }

        @if (selection(); as selected) {
          <section class="panel" aria-label="Confirmar suscripción">
            <h3>
              {{ selected.name }} · CLP
              {{ selected.monthlyClp.toLocaleString('es-CL') }} al mes
            </h3>
            <p>
              El cobro se repite cada mes hasta que canceles. Puedes cancelar en
              Mi negocio y conservar el período pagado.
            </p>
            <label
              >Correo del pagador
              <input
                type="email"
                required
                maxlength="160"
                autocomplete="email"
                [ngModel]="payerEmail()"
                (ngModelChange)="payerEmail.set($event); consent.set(false)"
                [readonly]="d.subscription?.status === 'pending'"
              />
            </label>
            <p class="muted">
              Usa el correo del titular del medio de pago. Puede ser distinto del de Trovio.
            </p>
            @if (d.subscription?.status === 'pending') {
              <p>
                Para cambiar el correo o pagar con tarjeta aquí, cancela primero la solicitud pendiente y espera la confirmación.
              </p>
            }
            <label
              ><input
                type="checkbox"
                [disabled]="!validPayer()"
                [checked]="consent()"
                (change)="consent.set($any($event.target).checked)"
              />
              Acepto el cobro mensual automático de CLP
              {{ selected.monthlyClp.toLocaleString('es-CL') }}.</label
            >
            @if (selected.publicKey && d.subscription?.status !== 'pending') {
              <h3>Tarjeta de débito o crédito</h3>
              <p>Paga aquí sin cuenta ni aplicación de Mercado Pago. Tu tarjeta debe admitir cobros mensuales.</p>
              @if (consent()) {
                <subscription-card
                  [publicKey]="selected.publicKey"
                  [amount]="selected.monthlyClp"
                  (tokenized)="startBilling(selected, $event)"
                />
              }
            }
            @if (!selected.publicKey || selected.hosted) {
              <button
                class="button"
                [disabled]="!consent() || busy()"
                (click)="startBilling(selected)"
              >
                Abrir Mercado Pago para pagar
              </button>
            }
            <button class="text-link" (click)="selection.set(null)">
              Volver
            </button>
          </section>
        }
      </section>
    }
  `,
})
export class BusinessSubscription extends AsyncPage implements OnInit {
  readonly client = inject(AutoClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = input.required<{
    sellerPlan?: SellerPlanUsage;
    subscription?: {
      planId: string;
      status: string;
      paymentState?: string;
      expiredAt?: string;
      paidUntil?: string;
      nextPayment?: string;
      settlementPending?: boolean;
      reviewRequired?: boolean;
      payerEmail?: string;
    } | null;
  }>();
  readonly editable = input.required<boolean>();
  readonly billingReturn = input(false);
  @Input({ required: true }) reload!: () => Promise<void>;
  readonly remainingListings = remainingListings;
  readonly listingLimitMessage = listingLimitMessage;

  ngOnInit() {
    const current = this.data().subscription;
    if (current && (this.billingReturn() || current.settlementPending))
      void this.updateBilling();
  }
  canEdit() {
    return this.editable() && !this.busy();
  }
  planAvailable(id: string): boolean {
    return !!this.client
      .config()
      ?.sellerPlans?.some(
        (plan: SellerPlan) => plan.id === id && plan.available,
      );
  }
  subscriptionStatus(status: string) {
    return (
      (
        {
          creating: 'en preparación',
          pending: 'pendiente de pago',
          authorized: 'autorizada por Mercado Pago',
          paused: 'pausada',
          cancelled: 'cancelada',
        } as Record<string, string>
      )[status] || status
    );
  }
  selection = signal<SellerPlan | null>(null);
  consent = signal(false);
  payerEmail = signal('');
  validPayer() {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.payerEmail().trim());
  }
  selectBilling(plan: SellerPlan) {
    if (this.data()?.subscription?.settlementPending) return;
    this.payerEmail.set(this.data()?.subscription?.payerEmail || '');
    this.consent.set(false);
    this.selection.set(plan);
  }
  async startBilling(
    plan: SellerPlan,
    card?: { token: string; device?: string },
  ) {
    if (
      !this.canEdit() ||
      this.data()?.subscription?.settlementPending ||
      !this.validPayer() ||
      !this.consent() ||
      this.selection() !== plan
    )
      return;
    this.selection.set(null);
    this.consent.set(false);
    await this.task(async () => {
      let result: any;
      try {
        result = await this.client.request(
          '/inventory/billing/checkout',
          'POST',
          {
            planId: plan.id,
            monthlyClp: plan.monthlyClp,
            recurringConsent: true,
            payerEmail: this.payerEmail().trim(),
            ...card,
          },
          true,
        );
      } catch (error) {
        // The server reserves a subscription reference before calling Mercado Pago.
        // Show the latest state so the owner can retry or cancel that reservation.
        await this.reload().catch(() => {});
        throw error;
      }
      if (!card && result.checkoutUrl && !this.destroyRef.destroyed)
        window.location.assign(result.checkoutUrl);
      else {
        await this.reload();
        this.notice.set('Consulta el estado de tu pago.');
      }
    });
  }
  async updateBilling() {
    this.selection.set(null);
    await this.task(async () => {
      const result = await this.client.request('/inventory/billing/refresh', 'POST', {}, true);
      await this.reload();
      if (!result?.subscription?.settlementPending)
        this.notice.set('Estado de suscripción actualizado.');
    });
  }
  async cancelBilling() {
    this.selection.set(null);
    const status = this.data().subscription?.status;
    if (!status || status === 'cancelled') return;
    const pending = ['creating', 'pending'].includes(status);
    if (
      !window.confirm(
        pending
          ? '¿Cancelar la solicitud de suscripción en Mercado Pago?'
          : '¿Cancelar la renovación mensual? Conservarás el período que ya pagaste.',
      )
    )
      return;
    await this.task(async () => {
      await this.client.request('/inventory/billing/cancel', 'POST', {}, true);
      await this.reload();
      this.notice.set(
        pending ? 'Solicitud cancelada.' : 'Renovación cancelada.',
      );
    });
  }
}
