import { resources, type EventType } from './billing-webhook.js';
import { problem } from './domain.js';
import { entitlementPlans, SELLER_PLANS, FOUNDER, isFounder } from './seller-plans.js';
export type PaidPlan = (typeof SELLER_PLANS)[1 | 2 | 3];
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
  nextPayment?: string;
  paymentState?: string;
  template?: string;
  consentAt?: string;
  agreement?: { version: string; acceptedAt: string; beforeVerification: boolean; copy: string[] };
  deliveries?: string[];
  version?: number;
  dispatchState?: 'prepared' | 'claimed' | 'abandoned';
  attemptedAt?: string;
  legacyUntil?: string;
  settlementPending?: boolean;
  authorizationObserved?: boolean;
  legacyReview?: boolean;
  cancelledAt?: string;
  expiredAt?: string;
  periods?: Record<
    string,
    {
      debit: number;
      until: string;
      state: 'approved' | 'refunded' | 'charged_back' | 'partial';
    }
  >;
};
export function needsSettlement(s: Subscription) {
  return (
    s.status === 'cancelled' && !!s.remoteId && s.settlementPending !== false
  );
}
export function currentSellerPlan(subscription?: Subscription) {
  return subscription?.paidUntil &&
    Date.parse(subscription.paidUntil) > Date.now()
    ? entitlementPlans.find((plan) => plan.id === subscription.planId) ||
        SELLER_PLANS[0]
    : SELLER_PLANS[0];
}
export function storeSellerPlan(data: any) {
  return isFounder(data) ? FOUNDER : currentSellerPlan(data?.subscription);
}
export function publicSubscription(subscription?: Subscription) {
  if (!subscription) return null;
  const { planId, status, paidUntil, checkedAt } = subscription;
  return {
    planId,
    status,
    paidUntil,
    checkedAt,
    amount: subscription.amount,
    agreement: subscription.agreement,
    expiredAt: subscription.expiredAt,
    payerEmail:
      subscription.status === 'pending' ? subscription.payerEmail : undefined,
    nextPayment: subscription.nextPayment,
    paymentState: subscription.paymentState,
    settlementPending: needsSettlement(subscription),
    reviewRequired:
      subscription.status === 'creating' &&
      (!subscription.consentAt ||
        Date.parse(subscription.consentAt) <= Date.now() - 86400000),
  };
}
export function paidMonthEnd(value: string) {
  const date = new Date(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, end.getUTCDate()));
  return date.toISOString();
}

export interface BillingConfig {
  collector: string;
  application: string;
  mode: 'off' | 'hosted' | 'card' | 'both';
  publicKey?: string;
  basicTestEnabled?: boolean;
  templates?: Partial<Record<PaidPlan['id'], string>>;
}
export type CardInput = { token: string; device?: string };
export class MercadoPagoBilling {
  constructor(
    private accessToken: string,
    private transport = fetch,
    readonly config: BillingConfig = {
      collector: '',
      application: '',
      mode: 'off',
    },
  ) {}
  enabled(plan: PaidPlan) {
    const c = this.config;
    if (plan.id === 'basica')
      return !!(c.basicTestEnabled && c.collector && c.application &&
        (c.mode === 'hosted' || c.mode === 'both'));
    return !!(
      c.collector &&
      c.application &&
      (c.mode === 'hosted' ||
        ((c.mode === 'card' || c.mode === 'both') &&
          c.publicKey &&
          c.publicKey !== this.accessToken &&
          c.templates?.[plan.id]))
    );
  }
  private merchant(resource: any, application = true) {
    if (
      !this.config.collector ||
      String(resource?.collector_id) !== this.config.collector ||
      (application &&
        (!this.config.application ||
          String(resource.application_id) !== this.config.application)) ||
      resource.live_mode === false
    )
      problem('BILLING_MISMATCH', 'No se pudo verificar el comercio.', 502);
  }
  async notification(type: EventType, id: string) {
    const obj = await this.request(resources[type] + encodeURIComponent(id));
    if (String(obj.id) !== id)
      return problem('BILLING_MISMATCH', 'Recurso no válido.', 502);
    if (type === 'subscription_preapproval_plan') {
      const plan = SELLER_PLANS.find(
        (p) => p.id !== 'gratis' && this.config.templates?.[p.id] === id,
      );
      if (plan && plan.id !== 'gratis') this.checkTemplate(obj, plan);
      return null;
    }
    if (type === 'subscription_authorized_payment') {
      if (!obj.preapproval_id) throw Error('BILLING_UNMATCHED');
      return {
        remote: String(obj.preapproval_id),
        payment: obj.payment?.id ? String(obj.payment.id) : undefined,
      };
    }
    if (type === 'payment') {
      this.merchant(obj, false);
      const linked = await this.request(
        '/authorized_payments/search?' +
          new URLSearchParams({ payment_id: id, limit: '15' }),
      );
      const matches = linked.results?.filter(
        (charge: any) =>
          String(charge.payment?.id) === id && charge.preapproval_id,
      );
      if (matches?.length > 1) throw Error('BILLING_AMBIGUOUS');
      return {
        remote: matches?.[0]?.preapproval_id
          ? String(matches[0].preapproval_id)
          : undefined,
        payment: id,
        reference: obj.external_reference
          ? String(obj.external_reference)
          : undefined,
      };
    }
    this.merchant(obj);
    return { remote: id, reference: String(obj.external_reference || '') };
  }
  checkTemplate(obj: any, plan: PaidPlan) {
    this.merchant(obj);
    const cycle = obj.auto_recurring;
    if (
      obj.id !== this.config.templates?.[plan.id] ||
      obj.status !== 'active' ||
      cycle?.frequency !== 1 ||
      cycle.frequency_type !== 'months' ||
      cycle.currency_id !== 'CLP' ||
      Number(cycle.transaction_amount) !== plan.monthlyClp ||
      cycle.free_trial ||
      cycle.repetitions ||
      obj.back_url !== 'https://trovio.cl/mi-negocio?billing=return'
    )
      problem(
        'BILLING_PLAN_INVALID',
        'El plan no coincide con las condiciones publicadas.',
        409,
      );
  }
  async request(
    path: string,
    method = 'GET',
    body?: any,
    device?: string,
  ): Promise<any> {
    let response: Response;
    try {
      response = await this.transport('https://api.mercadopago.com' + path, {
        method,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
          ...(device ? { 'X-Meli-Session-Id': device } : {}),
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
      if (
        body?.card_token_id &&
        path === '/preapproval' &&
        method === 'POST' &&
        response.status === 400 &&
        (['invalid_card_token', 'invalid_card_token_id'].includes(
          details?.code,
        ) ||
          [
            'invalid card_token_id',
            'card_token_id is required',
            'invalid card token',
          ].includes(String(details?.message).toLowerCase()))
      )
        return problem(
          'BILLING_CARD_REJECTED',
          'Mercado Pago rechazó la tarjeta. Vuelve a ingresar los datos.',
          422,
        );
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
    this.merchant(remote);
    const recurrence = remote.auto_recurring;
    if (
      typeof remote.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(remote.id) ||
      (remote.preapproval_plan_id || undefined) !== subscription.template ||
      (subscription.template && remote.status === 'pending') ||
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
    if (subscription.dispatchState === 'prepared') return null;
    const remote = await this.findRemote(subscription);
    if (!remote) return null;
    const recovered = this.withCheckout(subscription, remote);
    return recovered.status === 'pending' ? recovered : this.refresh(recovered);
  }
  async verifyTemplate(plan: PaidPlan) {
    const id = this.config.templates?.[plan.id];
    if (!id) return problem('BILLING_PLAN_INVALID', 'Plan sin configurar.');
    this.checkTemplate(
      await this.request('/preapproval_plan/' + encodeURIComponent(id)),
      plan,
    );
  }
  async create(subscription: Subscription, plan: PaidPlan, card?: CardInput) {
    if (subscription.template) {
      if (!card)
        return problem('BILLING_TOKEN_REQUIRED', 'Ingresa una tarjeta válida.');
      const result = await this.request(
        '/preapproval',
        'POST',
        {
          preapproval_plan_id: subscription.template,
          card_token_id: card.token,
          external_reference: subscription.reference,
          payer_email: subscription.payerEmail,
          status: 'authorized',
        },
        card.device,
      );
      return this.withCheckout(subscription, result);
    }
    const remote = await this.request('/preapproval', 'POST', {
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
    });
    return this.withCheckout(subscription, remote);
  }
  private authorizationObserved(s: Subscription, remote: any) {
    return (
      s.authorizationObserved ||
      s.status === 'authorized' ||
      s.status === 'paused' ||
      remote.status === 'authorized' ||
      remote.status === 'paused' ||
      !!remote.card_id ||
      !!remote.payment_method_id ||
      !!remote.payment_method_id_secondary ||
      undefined
    );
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
        checkout.origin !== 'https://www.mercadopago.cl' ||
        checkout.pathname !== '/subscriptions/checkout' ||
        checkout.searchParams.getAll('preapproval_id').length !== 1 ||
        checkout.username ||
        checkout.password ||
        checkout.searchParams.get('preapproval_id') !== String(remote.id))
    )
      problem(
        'BILLING_CHECKOUT_INVALID',
        'Mercado Pago no entregó un enlace de pago válido.',
        502,
      );
    return {
      ...subscription,
      remoteId: remote.id as string,
      authorizationObserved: this.authorizationObserved(subscription, remote),
      checkoutUrl:
        remote.status === 'pending'
          ? 'https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=' +
            remote.id
          : undefined,
      nextPayment:
        remote.status === 'authorized' ? remote.next_payment_date : undefined,
      status: remote.status as Subscription['status'],
      checkedAt: new Date().toISOString(),
    };
  }
  async refresh(
    subscription: Subscription,
    notifiedPayment?: string,
    expirePending = false,
  ): Promise<Subscription> {
    if (!subscription.remoteId) return subscription;
    const remote = await this.request(
      '/preapproval/' + encodeURIComponent(subscription.remoteId),
    );
    const updated = this.withCheckout(subscription, remote);
    const periods = { ...subscription.periods };
    const candidates = new Map<string, number>();
    const credited = new Set<string>();
    const cancelled =
      subscription.status === 'cancelled' || updated.status === 'cancelled';
    const cancelledAt =
      subscription.cancelledAt || new Date(Date.now()).toISOString();
    const rejected = new Set<string>();
    const terminal = new Set<string>();
    let legacyReview = subscription.legacyReview;
    const listed = new Set<string>();
    let complete = true;
    let expectedTotal: number | undefined;
    let legacyUntil =
      subscription.periods === undefined
        ? subscription.paidUntil
        : subscription.legacyUntil;
    // Keep previous evidence when search is stale. Re-read every current payment
    // independently, including older IDs when handling a late reversal.
    for (const [id, p] of Object.entries(periods)) {
      if (Date.parse(p.until) > Date.now() || id === notifiedPayment)
        candidates.set(id, p.debit);
    }
    let latest = -Infinity;
    let paymentState = subscription.paymentState;
    let offset = 0;
    while (true) {
      const page = await this.request(
        '/authorized_payments/search?' +
          new URLSearchParams({
            preapproval_id: subscription.remoteId,
            limit: '15',
            offset: String(offset),
          }),
      );
      if (!Array.isArray(page.results))
        return problem(
          'BILLING_MISMATCH',
          'No fue posible comprobar los cobros.',
          502,
        );
      for (const charge of page.results) {
        const date = Date.parse(charge.debit_date);
        if (
          !Number.isFinite(date) ||
          date > Date.now() ||
          charge.preapproval_id !== subscription.remoteId ||
          charge.currency_id !== 'CLP' ||
          Number(charge.transaction_amount) !== subscription.amount
        ) {
          complete = false;
          continue;
        }
        const id = String(charge.payment?.id);
        if (date > latest) {
          latest = date;
          paymentState =
            charge.payment?.status === 'rejected' ? 'rejected' : 'pending';
        }
        if (!/^\d+$/.test(id)) {
          complete = false;
          continue;
        }
        if (listed.has(id)) complete = false;
        listed.add(id);
        if (
          charge.status === 'processed' &&
          charge.payment.status === 'rejected' &&
          !periods[id]
        ) {
          rejected.add(id);
          if (cancelled) candidates.set(id, date);
        } else if (
          charge.status !== 'processed' ||
          !['approved', 'refunded', 'charged_back'].includes(
            charge.payment.status,
          )
        )
          complete = false;
        if (charge.payment.status === 'approved') credited.add(id);
        if (
          ((!periods[id] ||
            (cancelled && charge.payment.status !== periods[id].state)) &&
            ['approved', 'refunded', 'charged_back'].includes(
              charge.payment.status,
            )) ||
          id === notifiedPayment
        )
          candidates.set(id, date);
      }
      offset += page.results.length;
      const total = page.paging?.total;
      if (expectedTotal === undefined) expectedTotal = total;
      if (
        !Number.isSafeInteger(total) ||
        total !== expectedTotal ||
        offset > total
      )
        complete = false;
      if (
        !page.results.length ||
        (Number.isFinite(total) ? offset >= total : page.results.length < 15)
      )
        break;
      if (offset > 1500) throw Error('BILLING_PAGE_LIMIT');
    }
    if (notifiedPayment && !candidates.has(notifiedPayment))
      throw Error('BILLING_PAYMENT_NOT_INDEXED');
    for (const [id, debit] of candidates) {
      const payment = await this.request(
        '/v1/payments/' + encodeURIComponent(id),
      );
      if (
        String(payment.id) !== id ||
        String(payment.collector_id) !== this.config.collector ||
        payment.live_mode !== true ||
        payment.currency_id !== 'CLP' ||
        payment.transaction_amount !== subscription.amount ||
        (payment.external_reference !== subscription.reference &&
          !(
            legacyUntil &&
            payment.external_reference == null &&
            payment.preapproval_id === subscription.remoteId &&
            ['refunded', 'charged_back'].includes(payment.status)
          )) ||
        (payment.application_id != null &&
          String(payment.application_id) !== this.config.application) ||
        (payment.preapproval_id != null &&
          String(payment.preapproval_id) !== subscription.remoteId)
      ) {
        complete = false;
        if (
          legacyUntil &&
          ['refunded', 'charged_back'].includes(payment.status)
        )
          legacyReview = true;
        if (notifiedPayment === id) throw Error('BILLING_INCOMPLETE_PAYMENT');
        continue;
      }
      if (
        notifiedPayment === id &&
        payment.status === 'approved' &&
        !credited.has(id) &&
        !periods[id]
      )
        throw Error('BILLING_PAYMENT_NOT_INDEXED');
      const refunded = payment.transaction_amount_refunded;
      if (rejected.has(id)) {
        if (payment.status === 'rejected' && refunded === 0) terminal.add(id);
        else complete = false;
        continue;
      }
      const approved = Date.parse(payment.date_approved);
      const reversal =
        ['refunded', 'charged_back'].includes(payment.status) ||
        refunded === subscription.amount;
      // The previous implementation derived expiry from debit_date. Only
      // retire that fallback when this contract and that exact cycle match.
      const legacyMatch =
        legacyUntil &&
        (Date.parse(paidMonthEnd(new Date(debit).toISOString())) ===
          Date.parse(legacyUntil) ||
          (Number.isFinite(approved) &&
            Date.parse(paidMonthEnd(payment.date_approved)) ===
              Date.parse(legacyUntil)));
      if (reversal) {
        if (legacyMatch) legacyUntil = undefined;
        else if (legacyUntil) legacyReview = true;
        // Remember a reversal even if it arrived before the first approval.
        periods[id] = {
          debit,
          until:
            periods[id]?.until ??
            (Number.isFinite(approved) && approved <= Date.now()
              ? paidMonthEnd(payment.date_approved)
              : new Date(debit).toISOString()),
          state:
            payment.status === 'charged_back' ? 'charged_back' : 'refunded',
        };
        if (debit >= latest)
          paymentState =
            payment.status === 'charged_back' ? 'charged_back' : 'refunded';
      } else if (
        typeof refunded === 'number' &&
        refunded > 0 &&
        refunded < subscription.amount
      ) {
        // No automatic upgrade or loss of an already verified period on a partial refund.
        complete = false;
        if (periods[id]?.state === 'approved')
          periods[id] = { ...periods[id], state: 'partial' };
        if (debit >= latest) paymentState = 'partial';
      } else if (
        credited.has(id) &&
        remote.status !== 'pending' &&
        payment.status === 'approved' &&
        refunded === 0 &&
        (!payment.refunds ||
          (Array.isArray(payment.refunds) && payment.refunds.length === 0)) &&
        Number.isFinite(approved) &&
        approved <= Date.now() &&
        !['refunded', 'charged_back'].includes(periods[id]?.state)
      ) {
        if (legacyMatch) legacyUntil = undefined;
        periods[id] = {
          debit,
          until: paidMonthEnd(payment.date_approved),
          state: 'approved',
        };
        if (debit >= latest) paymentState = 'approved';
      } else {
        complete = false;
        if (
          notifiedPayment === id &&
          payment.status === 'approved' &&
          !periods[id]
        )
          throw Error('BILLING_INCOMPLETE_PAYMENT');
      }
    }
    if (
      expirePending &&
      subscription.status === 'pending' &&
      !subscription.template &&
      !subscription.paidUntil &&
      !subscription.paymentState &&
      !subscription.legacyUntil &&
      !Object.keys(periods).length &&
      complete &&
      offset === 0 &&
      expectedTotal === 0 &&
      this.abandoned(subscription, remote)
    ) {
      // Re-read after the payment search. Never use manual cancellation here:
      // it may also cancel an authorized renewal.
      const latestRemote = await this.request(
        '/preapproval/' + encodeURIComponent(subscription.remoteId),
      );
      this.validRemote(subscription, latestRemote);
      if (!this.abandoned(subscription, latestRemote))
        return this.refresh(subscription);
      const closed = await this.closeRemote(subscription, latestRemote);
      return { ...closed, expiredAt: closed.cancelledAt };
    }
    // A missing invoice (including an empty search) is not a negative receipt.
    const summaryCount = remote.summarized?.charged_quantity;
    // A complete-looking old page cannot settle the cycle at cancellation.
    const covered = Object.values(periods).some(
      (p) =>
        p.debit <= Date.parse(cancelledAt) &&
        Date.parse(paidMonthEnd(new Date(p.debit).toISOString())) >=
          Date.parse(cancelledAt) &&
        Date.parse(p.until) >= Date.parse(cancelledAt),
    );
    // An empty invoice page alone never releases a cancelled contract.
    const closedWithoutPayment =
      complete &&
      offset === 0 &&
      expectedTotal === 0 &&
      !notifiedPayment &&
      !Object.keys(periods).length &&
      (await this.verifyUnpaidCheckout({ ...updated, cancelledAt }, remote));
    const reconciled =
      complete &&
      offset === expectedTotal &&
      (remote.summarized?.pending_charge_quantity == null ||
        remote.summarized.pending_charge_quantity === 0) &&
      (covered || closedWithoutPayment) &&
      [...listed].every(
        (id) =>
          terminal.has(id) || (periods[id] && periods[id].state !== 'partial'),
      ) &&
      Object.keys(periods).every((id) => listed.has(id)) &&
      (summaryCount == null || summaryCount === listed.size - terminal.size);
    const paidUntil = [
      ...Object.values(periods)
        .filter((p) => ['approved', 'partial'].includes(p.state))
        .map((p) => p.until),
      legacyUntil || '',
    ]
      .filter((end) => Date.parse(end) > Date.now())
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .at(-1);
    return {
      ...updated,
      ...(cancelled
        ? {
            status: 'cancelled' as const,
            checkoutUrl: undefined,
            nextPayment: undefined,
            cancelledAt,
            settlementPending: remote.status !== 'cancelled' || !reconciled,
          }
        : {}),
      legacyReview: legacyUntil && legacyReview ? true : undefined,
      periods,
      paymentState,
      paidUntil,
      legacyUntil,
      checkedAt: new Date().toISOString(),
    };
  }
  private async verifyUnpaidCheckout(s: Subscription, remote: any) {
    if (
      !s.cancelledAt ||
      (s.expiredAt !== undefined && s.expiredAt !== s.cancelledAt) ||
      s.authorizationObserved ||
      s.status !== 'cancelled' ||
      s.template ||
      s.paymentState ||
      s.paidUntil ||
      s.legacyUntil ||
      s.legacyReview ||
      !s.reference ||
      !s.remoteId ||
      !s.checkedAt
    )
      return false;
    const closed = Date.parse(s.cancelledAt);
    // For early cancellations, match the original hosted reservation to the
    // provider creation time. Do not infer automatic expiry or reset the clock.
    const created = Date.parse(remote.date_created);
    if (s.expiredAt) {
      if (!(created <= closed - 30 * 60_000)) return false;
    } else if (
      s.dispatchState !== 'claimed' ||
      !s.consentAt ||
      !(
        Math.abs(created - Date.parse(s.consentAt)) <= 60_000 &&
        created <= closed
      )
    )
      return false;
    const unchanged = (r: any) =>
      r.status === 'cancelled' &&
      Math.abs(Date.parse(r.last_modified) - closed) <= 60_000 &&
      Date.parse(r.date_created) === created &&
      r.payment_method_id === null &&
      r.payment_method_id_secondary === null &&
      !r.card_id &&
      r.summarized?.last_charged_date === null &&
      [
        'charged_quantity',
        'pending_charge_quantity',
        'charged_amount',
        'pending_charge_amount',
        'last_charged_amount',
      ].every((k) => r.summarized[k] === null || r.summarized[k] === 0);
    if (!unchanged(remote)) return false;
    const payments = await this.request(
      '/v1/payments/search?' +
        new URLSearchParams({
          external_reference: s.reference,
          limit: '1',
          offset: '0',
        }),
    );
    if (
      payments.paging?.total !== 0 ||
      !Array.isArray(payments.results) ||
      payments.results.length
    )
      return false;
    const confirmed = await this.request(
      '/preapproval/' + encodeURIComponent(s.remoteId),
    );
    this.validRemote(s, confirmed);
    return (
      unchanged(confirmed) && confirmed.last_modified === remote.last_modified
    );
  }
  private abandoned(subscription: Subscription, remote: any) {
    const cutoff = Date.now() - 30 * 60_000;
    const summary = remote.summarized;
    const created = remote.date_created ?? subscription.consentAt;
    return (
      remote.status === 'pending' &&
      typeof created === 'string' &&
      Date.parse(created) <= cutoff &&
      (!subscription.consentAt ||
        Date.parse(subscription.consentAt) <= cutoff) &&
      !remote.card_id &&
      !remote.payment_method_id &&
      !summary?.last_charged_date &&
      [
        summary?.charged_amount,
        summary?.charged_quantity,
        summary?.pending_charge_quantity,
      ].every((value) => value == null || value === 0)
    );
  }
  async cancel(subscription: Subscription): Promise<Subscription> {
    const remote = subscription.remoteId
      ? await this.request(
          '/preapproval/' + encodeURIComponent(subscription.remoteId),
        )
      : await this.findRemote(subscription);
    if (!remote)
      return problem(
        'BILLING_PENDING',
        'Mercado Pago aún no confirma el intento. La cancelación no está confirmada.',
        409,
      );
    this.validRemote(subscription, remote);
    const closed = await this.closeRemote(subscription, remote);
    if (closed.template || closed.authorizationObserved || subscription.status !== 'pending')
      return closed;
    // Keep the confirmed cancellation even if a payment lookup is unavailable.
    try {
      return await this.refresh(closed);
    } catch {
      return closed;
    }
  }
  private async closeRemote(
    subscription: Subscription,
    remote: any,
  ): Promise<Subscription> {
    const known = { ...subscription, remoteId: remote.id };
    const result =
      remote.status === 'cancelled'
        ? remote
        : await this.request(
            '/preapproval/' + encodeURIComponent(remote.id),
            'PUT',
            { status: 'cancelled' },
          );
    this.validRemote(known, result);
    if (result.status !== 'cancelled')
      return problem(
        'BILLING_CANCEL_PENDING',
        'Mercado Pago todavía no confirmó la cancelación.',
        502,
      );
    // A buyer can authorize between GET and PUT. Even explicit zero counters
    // or a null card cannot rule out a delayed account-money debit.
    return {
      ...known,
      authorizationObserved:
        this.authorizationObserved(known, remote) ||
        this.authorizationObserved(known, result),
      status: 'cancelled',
      cancelledAt: new Date(Date.now()).toISOString(),
      settlementPending: true,
      nextPayment: undefined,
      checkoutUrl: undefined,
      checkedAt: new Date().toISOString(),
    };
  }
}
