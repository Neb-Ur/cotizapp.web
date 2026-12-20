import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import type { Request } from 'express';

export const resources = {
  subscription_preapproval: '/preapproval/',
  subscription_preapproval_plan: '/preapproval_plan/',
  subscription_authorized_payment: '/authorized_payments/',
  payment: '/v1/payments/',
};
export type EventType = keyof typeof resources;

export function verifiedEvent(req: Request, secret: string) {
  const query = new URL(req.originalUrl, 'https://trovio.cl').searchParams;
  const ids = query.getAll('data.id');
  const signedId = ids[0];
  // A body-only identifier is unsigned. Discard it even if the signature is valid.
  const type = req.body?.type ?? query.get('type');
  const requestId = req.get('x-request-id');
  const fields = (req.get('x-signature') || '').split(',').map((x) => x.trim());
  const timestamps = fields.filter((x) => x.startsWith('ts='));
  const ts = timestamps[0]?.slice(3);
  if (
    !secret ||
    ids.length > 1 ||
    query.getAll('type').length > 1 ||
    (signedId !== undefined && !/^[a-zA-Z0-9_-]{1,128}$/.test(signedId)) ||
    (requestId !== undefined && !/^[a-zA-Z0-9_-]{1,160}$/.test(requestId)) ||
    typeof type !== 'string' ||
    !Object.hasOwn(resources, type) ||
    (query.has('type') && !Object.hasOwn(resources, query.get('type')!)) ||
    (signedId !== undefined &&
      req.body?.data?.id != null &&
      String(req.body.data.id).toLowerCase() !== signedId.toLowerCase()) ||
    timestamps.length !== 1 ||
    !/^(\d{10}|\d{13})$/.test(ts)
  )
    return;
  // Redeliveries may reuse a timestamp. Deduplicate durably, not by clock skew.
  const manifest =
    (signedId ? `id:${signedId.toLowerCase()};` : '') +
    (requestId ? `request-id:${requestId};` : '') +
    `ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest();
  if (
    !fields.some(
      (x) =>
        /^v1=[a-f0-9]{64}$/i.test(x) &&
        timingSafeEqual(expected, Buffer.from(x.slice(3), 'hex')),
    )
  )
    return;
  // Mercado Pago's simulator may send different known topics in the URL
  // and body. Neither topic is signed. Reconcile stored contracts only.
  const routedId =
    query.has('type') && query.get('type') !== type
      ? undefined
      : signedId?.toLowerCase();
  return {
    type: type as EventType,
    id: routedId,
    // The topic is an untrusted routing hint, NOT part of MP's signature.
    // Partition replay keys so a misclassified copy cannot consume another topic.
    key: createHash('sha256')
      .update(manifest)
      .update('\0')
      .update(routedId ? type : 'quarantine')
      .digest('hex'),
  };
}
