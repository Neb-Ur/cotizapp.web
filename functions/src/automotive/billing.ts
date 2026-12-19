import { problem } from './domain.js';
import { SELLER_PLANS } from './seller-plans.js';
export type PaidPlan = (typeof SELLER_PLANS)[1 | 2];
export type Subscription = {
  reference: string;
  planId: PaidPlan['id'];
  amount: number;
  payerEmail: string;
  remoteId?: string;
  checkoutUrl?: string;
  status: 'creating' | 'pending' | 'authorized' | 'paused' | 'cancelled';
  paidUntil?: string;
  checkedAt?: string;
};
export function currentSellerPlan(subscription?: Subscription) {
  return subscription?.paidUntil &&
    Date.parse(subscription.paidUntil) > Date.now()
    ? SELLER_PLANS.find((plan) => plan.id === subscription.planId) ||
        SELLER_PLANS[0]
    : SELLER_PLANS[0];
}
export function publicSubscription(subscription?: Subscription) {
  if (!subscription) return null;
  const { planId, status, paidUntil, checkedAt } = subscription;
  return { planId, status, paidUntil, checkedAt };
}
function paidMonthEnd(value: string) {
  const date = new Date(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, end.getUTCDate()));
  return date.toISOString();
}

export class MercadoPagoBilling {
  constructor(
    private accessToken: string,
    private transport = fetch,
  ) {}
  async request(
    path: string,
    method = 'GET',
    body?: any,
    idempotencyKey?: string,
  ): Promise<any> {
    let response: Response;
    try {
      response = await this.transport('https://api.mercadopago.com' + path, {
        method,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      return problem(
        'BILLING_UNAVAILABLE',
        'Mercado Pago no respondió. Intenta actualizar el estado antes de volver a contratar.',
        503,
      );
    }
    if (!response.ok) {
      const details = (await response.json().catch(() => ({}))) as any;
      const causes = Array.isArray(details?.cause) ? details.cause : [];
      const reason = [
        details?.error,
        details?.code,
        details?.message,
        ...causes.flatMap((cause: any) => [cause?.code, cause?.description]),
      ]
        .filter((value) => typeof value === 'string')
        .join(' ')
        .toLowerCase();
      const operation = path.startsWith('/preapproval/search')
        ? 'búsqueda de suscripción'
        : path === '/preapproval'
          ? 'creación de suscripción'
          : path.startsWith('/preapproval/')
            ? 'gestión de suscripción'
            : path.startsWith('/authorized_payments/')
              ? 'consulta de cobros'
              : 'consulta de pago';
      let diagnosis = 'rechazo del proveedor';
      let message = `Mercado Pago rechazó la ${operation} (HTTP ${response.status}).`;
      if (
        /both payer and collector must be real or test users|different site/.test(
          reason,
        )
      ) {
        diagnosis = 'cuentas incompatibles';
        message =
          'Mercado Pago requiere que el comercio y el comprador sean del mismo país y ambiente (ambos reales o ambos de prueba).';
      } else if (
        /rejected_by_regulations_collector_non_compliant|verification.*collector|collector.*verification/.test(
          reason,
        )
      ) {
        diagnosis = 'comercio sin verificar';
        message =
          'Mercado Pago requiere completar la verificación del comercio vendedor para crear suscripciones.';
      } else if (
        response.status === 401 ||
        /invalid.credentials|invalid.*access.token|unauthorized use of live credentials/.test(
          reason,
        )
      ) {
        diagnosis = 'credenciales';
        message =
          'Mercado Pago rechazó la autenticación. Revisa el Access Token de la aplicación de Suscripciones.';
      } else if (/amount|monto|minimum|currency|moneda/.test(reason)) {
        diagnosis = 'monto o moneda';
        message =
          'Mercado Pago rechazó el monto o la moneda del plan. Revisa los límites de suscripciones en CLP.';
      } else if (/payer|pagador|email|correo/.test(reason)) {
        diagnosis = 'comprador';
        message =
          'Mercado Pago rechazó los datos del comprador. Verifica que el correo de Trovio corresponda a la cuenta pagadora.';
      } else if (response.status === 403) {
        diagnosis = 'permiso del comercio';
        message =
          'Mercado Pago no autorizó esta operación. Revisa la habilitación del producto Suscripciones y la cuenta vendedora.';
      }
      console.warn('BILLING_PROVIDER_ERROR', {
        operation,
        status: response.status,
        diagnosis,
      });
      problem('BILLING_PROVIDER_ERROR', message, 502);
    }
    return response.json();
  }
  validRemote(subscription: Subscription, remote: any) {
    const recurrence = remote.auto_recurring;
    if (
      !remote.id ||
      remote.external_reference !== subscription.reference ||
      (subscription.remoteId && remote.id !== subscription.remoteId) ||
      recurrence?.currency_id !== 'CLP' ||
      Number(recurrence.transaction_amount) !== subscription.amount ||
      recurrence.frequency !== 1 ||
      recurrence.frequency_type !== 'months' ||
      !['pending', 'authorized', 'paused', 'cancelled'].includes(remote.status)
    )
      problem(
        'BILLING_MISMATCH',
        'No fue posible verificar las condiciones de la suscripción.',
        502,
      );
  }
  async findRemote(subscription: Subscription) {
    let offset = 0;
    let match: any;
    while (true) {
      const found = await this.request(
        '/preapproval/search?' +
          new URLSearchParams({
            payer_email: subscription.payerEmail,
            limit: '20',
            offset: String(offset),
          }),
      );
      if (!Array.isArray(found.results))
        problem(
          'BILLING_MISMATCH',
          'No fue posible comprobar la suscripción existente.',
          502,
        );
      for (const remote of found.results) {
        if (remote.external_reference !== subscription.reference) continue;
        if (match)
          problem(
            'BILLING_PENDING',
            'Hay más de una solicitud en Mercado Pago. Contacta a soporte antes de contratar.',
            409,
          );
        match = remote;
      }
      offset += found.results.length;
      if (!found.results.length || offset >= Number(found.paging?.total || 0))
        break;
    }
    return match
      ? this.request('/preapproval/' + encodeURIComponent(match.id))
      : null;
  }
  async recover(subscription: Subscription): Promise<Subscription | null> {
    const remote = await this.findRemote(subscription);
    if (!remote) return null;
    const recovered = this.withCheckout(subscription, remote);
    return recovered.status === 'pending' ? recovered : this.refresh(recovered);
  }
  async create(subscription: Subscription, plan: PaidPlan) {
    // A reserved reference is persisted before contacting the provider. Look for it on retries.
    const remote =
      (await this.findRemote(subscription)) ||
      (await this.request(
        '/preapproval',
        'POST',
        {
          reason: `Trovio · ${plan.name}`,
          external_reference: subscription.reference,
          payer_email: subscription.payerEmail,
          auto_recurring: {
            frequency: 1,
            frequency_type: 'months',
            transaction_amount: subscription.amount,
            currency_id: 'CLP',
          },
          back_url: 'https://trovio.cl/mi-negocio?billing=return',
          status: 'pending',
        },
        subscription.reference,
      ));
    return this.withCheckout(subscription, remote);
  }
  private withCheckout(subscription: Subscription, remote: any): Subscription {
    this.validRemote(subscription, remote);
    let checkout: URL | undefined;
    if (remote.init_point) {
      try {
        checkout = new URL(remote.init_point);
      } catch {
        /* invalid provider link */
      }
    }
    if (
      remote.status === 'pending' &&
      (!checkout ||
        checkout.protocol !== 'https:' ||
        !/^www\.mercadopago\.(cl|com|com\.ar)$/.test(checkout.hostname))
    )
      problem(
        'BILLING_CHECKOUT_INVALID',
        'Mercado Pago no entregó un enlace de pago válido.',
        502,
      );
    return {
      ...subscription,
      remoteId: remote.id as string,
      checkoutUrl: checkout?.href,
      status: remote.status as Subscription['status'],
      checkedAt: new Date().toISOString(),
    };
  }
  async refresh(subscription: Subscription): Promise<Subscription> {
    if (!subscription.remoteId) return subscription;
    const remote = await this.request(
      '/preapproval/' + encodeURIComponent(subscription.remoteId),
    );
    this.validRemote(subscription, remote);
    let paidUntil: string | undefined;
    let offset = 0;
    // Verify the individual payment as well as the subscription charge; authorization alone grants no quota.
    while (true) {
      const charges = await this.request(
        '/authorized_payments/search?' +
          new URLSearchParams({
            preapproval_id: subscription.remoteId,
            limit: '15',
            offset: String(offset),
          }),
      );
      if (!Array.isArray(charges.results))
        problem(
          'BILLING_MISMATCH',
          'No fue posible comprobar los cobros.',
          502,
        );
      for (const charge of charges.results) {
        if (
          charge.preapproval_id !== subscription.remoteId ||
          charge.currency_id !== 'CLP' ||
          Number(charge.transaction_amount) !== subscription.amount ||
          charge.payment?.status !== 'approved' ||
          !charge.payment.id ||
          !Number.isFinite(Date.parse(charge.debit_date))
        )
          continue;
        const end = paidMonthEnd(charge.debit_date);
        if (Date.parse(end) <= Date.now() || (paidUntil && end <= paidUntil))
          continue;
        const payment = await this.request(
          '/v1/payments/' + encodeURIComponent(charge.payment.id),
        );
        if (
          String(payment.id) === String(charge.payment.id) &&
          payment.status === 'approved' &&
          payment.currency_id === 'CLP' &&
          Number(payment.transaction_amount) === subscription.amount &&
          Number(payment.transaction_amount_refunded || 0) === 0 &&
          Number.isFinite(Date.parse(payment.date_approved)) &&
          Date.parse(payment.date_approved) <= Date.now()
        )
          paidUntil = end;
      }
      offset += charges.results.length;
      if (
        !charges.results.length ||
        offset >= Number(charges.paging?.total || 0)
      )
        break;
    }
    return {
      ...subscription,
      status: remote.status,
      paidUntil,
      checkedAt: new Date().toISOString(),
    };
  }
  async cancel(subscription: Subscription) {
    if (!subscription.remoteId)
      return { ...subscription, status: 'cancelled' as const };
    const result = await this.request(
      '/preapproval/' + encodeURIComponent(subscription.remoteId),
      'PUT',
      { status: 'cancelled' },
    );
    this.validRemote(subscription, result);
    if (result.status !== 'cancelled')
      problem(
        'BILLING_CANCEL_PENDING',
        'Mercado Pago todavía no confirmó la cancelación.',
        502,
      );
    return {
      ...subscription,
      status: 'cancelled' as const,
      checkedAt: new Date().toISOString(),
    };
  }
}
