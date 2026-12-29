import {
  earlyPayment,
  legalVersion,
  operator,
} from '../../../functions/src/automotive/terms';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject,
  input,
  Input,
  signal,
  OnInit,
} from '@angular/core';
import { AutoClient } from './client';
import { AsyncPage } from './shared';
import { SubscriptionCard } from './subscription-card';
import { subscriptionSalesEnabled } from '../../../functions/src/automotive/seller-plans';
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
  imports: [RouterLink, CommonModule, SellerPlans, SubscriptionCard],
  styles: [
    `
      .seller-plan-usage {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
        align-items: start;
      }
      .sr-only {
        position: absolute;
        clip-path: inset(50%);
        width: 1px;
        height: 1px;
        overflow: hidden;
        white-space: nowrap;
      }
      .usage,
      .comparison,
      .checkout {
        padding: 16px;
        margin: 0;
        min-width: 0;
      }
      .usage {
        border-top: 3px solid #008569;
      }
      .usage h2,
      .comparison h3,
      .checkout h3 {
        font-size: 18px;
        margin: 0;
      }
      .comparison > p,
      .usage p,
      .checkout p,
      .business-access p,
      .guide p {
        margin: 8px 0;
        font-size: 13px;
        line-height: 1.5;
      }
      .usage progress {
        width: 100%;
        height: 7px;
        accent-color: #008569;
        display: block;
        margin: 8px 0 0;
        border: 0;
        border-radius: 6px;
        overflow: hidden;
      }
      progress::-webkit-progress-bar {
        background: #e3ecee;
      }
      progress::-webkit-progress-value {
        background: #008569;
      }
      .usage .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin: 6px 0 0;
      }
      .usage .actions button {
        font-size: 13px;
        min-height: 44px;
        padding: 6px 9px;
        flex: 1 1 auto;
      }
      .usage .actions svg {
        flex: none;
      }
      .plan-title,
      .price-title {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .price-title {
        margin-bottom: 10px;
      }
      .price-title small {
        color: #526a79;
        font-size: 12px;
      }
      details {
        padding: 0;
        margin: 0;
        font-size: 13px;
      }
      summary {
        cursor: pointer;
        min-height: 44px;
        display: flex;
        align-items: center;
        gap: 8px;
        color: #006854;
      }
      summary::-webkit-details-marker {
        display: none;
      }
      .guide summary::before {
        content: 'i';
        border: 1.5px solid;
        border-radius: 50%;
        width: 17px;
        height: 17px;
        text-align: center;
        line-height: 16px;
        font-weight: 800;
      }
      .business-access {
        display: block;
        border: none;
        background: #103446;
        color: white;
        border-radius: 12px;
        margin: 0;
        padding: 0 12px;
      }
      .business-access summary {
        color: white;
        justify-content: space-between;
        flex-wrap: wrap;
        font-size: 14px;
        padding: 10px 0;
      }
      .business-access summary span {
        font-size: 12px;
        color: #87f0d1;
      }
      .business-access summary::after {
        content: '+';
        font-size: 20px;
      }
      .business-access[open] summary::after {
        content: '−';
      }
      .business-access a {
        background: white;
        color: #103446;
        min-height: 44px;
        margin-bottom: 12px;
      }
      .verification-choice {
        background: #fff7e6;
        color: #583c08;
        padding: 14px;
        margin: 12px 0;
        border-radius: 12px;
      }
      .verification-choice a {
        display: inline-block;
        padding: 8px 0;
        font-weight: 700;
      }
      .checkout label {
        margin: 12px 0;
      }
      .checkout {
        scroll-margin-top: 100px;
      }
      .checkout label input {
        flex: none;
        margin: 2px 0;
      }
      .checkout label {
        flex-direction: row;
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 12px;
        background: #eff8f5;
        border-radius: 10px;
      }
      .checkout .text-link {
        min-height: 44px;
        margin-inline: 12px;
      }
      @media (min-width: 820px) {
        .seller-plan-usage {
          grid-template-columns: minmax(300px, 2fr) minmax(0, 3fr);
          gap: 20px;
        }
        .usage,
        .comparison,
        .checkout {
          padding: 22px;
        }
      }
      @media (max-width: 420px) {
        .usage,
        .comparison,
        .checkout {
          padding: 12px;
        }
        .usage .actions button {
          padding-inline: 4px;
          font-size: 12px;
        }
        .business-access summary {
          gap: 4px;
          font-size: 13px;
        }
        .business-access summary span {
          font-size: 11px;
        }
      }
    `,
  ],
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
      <section class="seller-plan-usage" aria-label="Cupo de publicaciones">
        <div class="panel usage">
          <div class="plan-title">
            <h2>Plan {{ plan.name }}</h2>
            @if (plan.monthlyClp) {
              <strong
                >&#36;{{ plan.monthlyClp.toLocaleString('es-CL') }} /
                mes</strong
              >
            }
          </div>
          @if (plan.branchLimit) {
            <p>{{ plan.branchLimit }} {{ plan.branchLimit === 1 ? 'sucursal incluida' : 'sucursales incluidas' }} · Una persona por sede además del administrador. Altas próximamente.</p>
          }
          @if (plan.id === 'fundador') { <p>Plan gratuito permanente · Acceso anticipado a todas las funcionalidades.</p><a routerLink="/sucursales" class="button small">Sucursales y equipo</a> }
          <p>
            <strong
              >{{ plan.activeCount
              }}{{
                plan.activeLimit === null ? '' : ' de ' + plan.activeLimit
              }}
              piezas sueltas activas</strong
            >
            @if (plan.activeLimit !== null) {
              · {{ remainingListings(plan) }} disponibles
            }
          </p>
          @if (plan.donorLimit != null) {
            <p><strong>{{ plan.donorCount || 0 }} de {{ plan.donorLimit }} autos en desarme activos</strong></p>
            @if ((plan.donorCount || 0) > plan.donorLimit) {
              <p class="alert">Los autos que exceden el límite y sus piezas se conservan ocultos en el inventario.</p>
            }
          }
          <p>{{ plan.linkedCount || 0 }} piezas vinculadas a autos, sin consumir cupos de piezas sueltas.</p>
          @if (plan.activeLimit) {
            <progress
              aria-label="Cupos usados"
              [value]="plan.activeCount"
              [max]="plan.activeLimit"
            ></progress>
          }
          @if (
            plan.activeLimit !== null && plan.activeCount > plan.activeLimit
          ) {
            <p class="alert">
              Hay {{ plan.activeCount - plan.activeLimit }} piezas ocultas por
              el límite del plan. Se conservan en tu inventario.
            </p>
          }
          @if (!remainingListings(plan)) {
            <p class="alert">{{ listingLimitMessage(plan) }}</p>
          }
          @if (!d.store?.verified) {
            <div class="verification-choice">
              <strong>Verifica tu negocio para obtener el sello</strong>
              <p>
                Puedes publicar sin sello. La verificación comercial es gratuita y opcional.
              </p>
              @if (d.subscription && d.subscription.status !== 'cancelled') {
                <p>
                  La revisión no detiene el cobro mensual. Puedes cancelar desde
                  aquí.
                </p>
              }
              <a routerLink="/mi-negocio" [queryParams]="{ tab: 'profile' }"
                >Verificar mi negocio gratis</a
              >
            </div>
          }
          @if (d.subscription; as subscription) {
            @if (subscription.agreement; as agreement) {
              <button
                type="button"
                class="text-link"
                (click)="download(agreement.copy)"
              >
                Descargar condiciones aceptadas
              </button>
            }
            <p>
              @if (subscription.expiredAt && plan.id === 'gratis') {
                La solicitud venció después de 30 minutos sin autorización.
                Sigues con el plan Gratis.
              } @else {
                Suscripción {{ subscriptionStatus(subscription.status) }}.
              }
              @if (subscription.status === 'pending') {
                @if (planAvailable(subscription.planId)) {
                  Falta autorizar el medio de pago en Mercado Pago. Si no lo
                  autorizas en 30 minutos, la solicitud vencerá automáticamente.
                } @else {
                  Esta solicitud anterior no se puede reanudar aquí. Actualiza
                  su estado o cancela la solicitud para volver a intentar.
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
                Cobro rechazado. Revisa el medio de pago en Mercado Pago antes
                del próximo intento.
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
                <strong>En revisión.</strong>
                Estamos comprobando si hubo cobros en Mercado Pago. La revisión
                es automática y puede tardar varios minutos. Si el bloqueo
                continúa, contacta a soporte.
              }
              @if (subscription.reviewRequired) {
                Tu solicitud requiere revisión de soporte. No vuelvas a pagar
                mientras la verificamos.
              } @else if (subscription.status === 'creating') {
                Estamos verificando tu solicitud. Si no cambia, contacta a
                soporte antes de volver a contratar.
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
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <path
                    d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1"
                  />
                </svg>
                <span
                  >Actualizar<span class="sr-only"> estado del pago</span></span
                >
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
        </div>
        @if (salesEnabled && !selection()) {
          <div class="panel comparison">
            <div class="price-title">
              <h3>Planes y cupos</h3>
              <small>CLP / mes</small>
            </div>
            @if (client.config()?.sellerPlans; as plans) {
              <seller-plans
                [plans]="plans"
                [unverified]="!d.store?.verified"
                [disabled]="!canEdit()"
                [currentPlanId]="plan.id"
                [subscription]="d.subscription || null"
                (choose)="selectBilling($event)"
              >
                <details
                  class="business-access seller-plan-card"
                  name="plan-details"
                >
                  <summary>
                    Trovio Business
                    {{ plan.id === 'business' ? '· Actual' : '' }}
                    @if (client.config()?.businessMonthlyClp; as price) {
                      <span
                        >&#36;{{ price.toLocaleString('es-CL') }} CLP al
                        mes</span
                      >
                    }
                  </summary>
                  <p>
                    Piezas sin límite, hasta 10 sucursales, gestión de equipo y
                    365 días de estadísticas.
                  </p>
                  @if (plan.id === 'business') {
                    <a class="button small" routerLink="/sucursales"
                      >Sucursales y equipo</a
                    >
                  } @else {
                    @if (!d.store?.verified) {
                      <p>Puedes publicar sin sello.</p>
                    }
                    <p>La contratación en línea aún no está disponible.</p>
                    <a class="button small" routerLink="/contacto"
                      >Consultar por Business</a
                    >
                  }
                </details>
              </seller-plans>
            }
            @if (plan.id === 'gratis' && !d.subscription) {
              <p>
                Puedes cambiar de plan en cualquier momento desde Suscripción.
              </p>
              <a
                class="button full"
                routerLink="/mi-negocio"
                [queryParams]="{ tab: 'inventory' }"
                >Continuar con Gratis</a
              >
            }
            <details class="guide">
              <summary>Cupos, pagos y cambios de plan</summary>
              <p>
                Cada pieza publicada y disponible ocupa un cupo, sin importar
                cuántas unidades tengas. El cupo aumenta al confirmar el pago en
                Mercado Pago.
              </p>
              @if (d.subscription?.status === 'pending') {
                <p>
                  Para elegir otro plan, cancela primero la solicitud pendiente.
                </p>
              } @else if (d.subscription?.status === 'cancelled') {
                <p>
                  Podrás elegir otro plan cuando termine el período pagado y se
                  confirmen los cobros pendientes.
                </p>
              } @else if (d.subscription) {
                <p>
                  Para cambiar de plan, cancela la renovación y espera a que
                  termine el período pagado. Tus piezas se conservan.
                </p>
              }
            </details>
          </div>
        }
        @if (salesEnabled ? selection() : null; as selected) {
          <section
            class="panel checkout"
            tabindex="-1"
            #checkout
            aria-label="Confirmar suscripción"
          >
            <h3>
              {{ selected.name }} · CLP
              {{ selected.monthlyClp.toLocaleString('es-CL') }} al mes
            </h3>
            <p>
              Total mensual con impuestos aplicables. Proveedor {{ operator }}.
              El cobro es mensual. Cancela la renovación en Mi negocio cuando
              quieras y conserva el período pagado.
            </p>
            <p>
              Hasta {{ selected.activeLimit }} piezas sueltas activas ·
              {{ selected.photoLimit }} fotos por pieza ·
              {{ selected.featuredLimit || 0 }} destacados · estadísticas de
              {{ selected.statsDays }} días.
            </p>
            @if (!d.store?.verified) {
              <div class="verification-choice">
                <strong>¿Quieres verificar antes de pagar?</strong>
                <p>
                  Puedes publicar con Gratis sin verificar tu negocio. Si pagas ahora, el
                  período pagado corre desde el cobro, incluso si la solicitud
                  se rechaza.
                </p>
                <a routerLink="/mi-negocio" [queryParams]="{ tab: 'profile' }"
                  >Verificar primero sin pagar</a
                >
              </div>
              <label
                ><input
                  type="checkbox"
                  [checked]="earlyConsent()"
                  (change)="earlyConsent.set($any($event.target).checked)"
                />{{ earlyPayment }}</label
              >
            }
            <p>
              Revisa los
              <a
                routerLink="/terminos-condiciones"
                target="_blank"
                rel="noopener"
                >términos del plan</a
              >
              y la
              <a routerLink="/privacidad" target="_blank" rel="noopener"
                >privacidad</a
              >. Cuando proceda, puedes ejercer el retracto dentro de 10 días
              desde la contratación y antes de la prestación del servicio.
              <a routerLink="/contacto" target="_blank" rel="noopener"
                >Solicitar retracto o ayuda</a
              >.
            </p>
            @if (!selected.publicKey || selected.hosted) {
              <p>
                El pago se realiza en el sitio de Mercado Pago. Puedes continuar
                sin cuenta y usar una tarjeta de débito o crédito habilitada
                para cobros mensuales.
              </p>
            }
            <label
              ><input
                type="checkbox"
                [checked]="consent()"
                (change)="consent.set($any($event.target).checked)"
              />
              Acepto el cobro mensual automático de CLP
              {{ selected.monthlyClp.toLocaleString('es-CL') }} y los términos
              de la suscripción (versión {{ version }}).</label
            >
            @if (
              selected.publicKey &&
              !selected.hosted &&
              d.subscription?.status !== 'pending'
            ) {
              <h3>Tarjeta de débito o crédito</h3>
              <p>
                Paga aquí sin cuenta ni aplicación de Mercado Pago. Tu tarjeta
                debe admitir cobros mensuales.
              </p>
              @if (accepted()) {
                <subscription-card
                  [publicKey]="selected.publicKey"
                  [amount]="selected.monthlyClp"
                  [email]="client.user()?.email || ''"
                  (tokenized)="startBilling(selected, $event)"
                />
              }
            }
            @if (!selected.publicKey || selected.hosted) {
              <button
                class="button"
                [disabled]="!accepted() || busy()"
                (click)="startBilling(selected)"
              >
                Continuar al pago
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
  readonly salesEnabled: boolean = subscriptionSalesEnabled;
  readonly client = inject(AutoClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = input.required<{
    store?: { verified?: boolean };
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
      agreement?: { copy: string[] };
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
    return this.salesEnabled && !!this.client
      .config()
      ?.sellerPlans?.some(
        (plan: SellerPlan) =>
          plan.id === id && plan.available && (!plan.publicKey || plan.hosted),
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
  @ViewChild('checkout') set checkout(
    element: ElementRef<HTMLElement> | undefined,
  ) {
    if (element) queueMicrotask(() => element.nativeElement.focus());
  }
  selection = signal<SellerPlan | null>(null);
  readonly earlyPayment = earlyPayment;
  readonly operator = operator;
  readonly version = legalVersion;
  earlyConsent = signal(false);
  consent = signal(false);
  accepted() {
    return (
      this.consent() &&
      (this.data().store?.verified === true || this.earlyConsent())
    );
  }
  download(copy: string[]) {
    const url = URL.createObjectURL(
      new Blob([copy.join('\n\n')], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'condiciones-trovio.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  selectBilling(plan: SellerPlan) {
    if (this.data()?.subscription?.settlementPending) return;
    this.earlyConsent.set(false);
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
      !this.accepted() ||
      this.selection() !== plan
    )
      return;
    const early = this.earlyConsent();
    this.selection.set(null);
    this.earlyConsent.set(false);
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
            termsVersion: legalVersion,
            ...(early ? { beforeVerification: true } : {}),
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
      const result = await this.client.request(
        '/inventory/billing/refresh',
        'POST',
        {},
        true,
      );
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
