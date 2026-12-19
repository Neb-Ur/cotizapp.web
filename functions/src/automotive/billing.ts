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
    if (!response.ok)
      problem(
        'BILLING_PROVIDER_ERROR',
        'Mercado Pago no pudo completar la operación. Verifica las credenciales, moneda y monto del plan o intenta nuevamente.',
        502,
      );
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
  async create(subscription: Subscription, plan: PaidPlan) {
    // A reserved reference is persisted before contacting the provider. Look for it on retries.
    const found = await this.request(
      '/preapproval/search?' +
        new URLSearchParams({
          payer_email: subscription.payerEmail,
          limit: '20',
        }),
    );
    const matches = (found.results || []).filter(
      (remote: any) => remote.external_reference === subscription.reference,
    );
    if (matches.length > 1)
      problem(
        'BILLING_PENDING',
        'Hay más de una solicitud en Mercado Pago. Contacta a soporte antes de contratar.',
        409,
      );
    const remote =
      (matches[0]
        ? await this.request(
            '/preapproval/' + encodeURIComponent(matches[0].id),
          )
        : null) ||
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
