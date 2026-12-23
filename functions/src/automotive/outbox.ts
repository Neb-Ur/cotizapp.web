import { sendContract, sendVerification } from './resend.js';
import { pruneTraffic } from './traffic.js';
import { AutoService } from './service.js';
import { cleanupObjects } from './media.js';

export function mailStatus() {
  if (process.env.TROVIO_RESEND_ENABLED === 'true')
    return { configured: true, provider: 'resend' };
  return {
    configured: false,
    provider: 'pending',
    todo: 'transactional_email',
  };
}
export async function dispatchOutbox(
  service: AutoService,
  verificationOnly = false,
) {
  // Stop pending notifications for retired flows.
  if (verificationOnly !== true)
    await service.pool.query(
      "UPDATE findi.auto_outbox SET state='cancelado' WHERE (payload->>'kind'='invitation' OR payload ? 'quoteId') AND state IN ('pendiente','fallido','enviando')",
    );
  await service.pool.query(
    "UPDATE findi.auto_outbox SET state='cancelado' WHERE payload->>'kind'='verification' AND state IN ('pendiente','fallido','enviando') AND (payload->>'event'='corregir' OR created_at<=now()-interval '23 hours')",
  );
  let sent = 0,
    failed = 0;
  for (let i = 0; i < 30; i++) {
    const item = await service.tx(async (c) => {
      const row = await service.one(
        "SELECT * FROM findi.auto_outbox WHERE (state IN ('pendiente','fallido') OR (state='enviando' AND available_at<now())) AND available_at<=now() AND attempts<12 AND ((NOT $2::boolean AND payload->>'kind' IN ('cleanup','billing')) OR ($1::boolean AND (payload->>'kind'='contract' OR (payload->>'kind'='verification' AND payload->>'event' IN ('solicitud','verificado','rechazado','suspendido') AND created_at>now()-interval '23 hours')))) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",
        [
          !!process.env.TROVIO_RESEND_API_KEY && mailStatus().configured,
          verificationOnly === true,
        ],
        c,
      );
      if (!row) return null;
      await c.query(
        "UPDATE findi.auto_outbox SET state='enviando',attempts=attempts+1,available_at=now()+interval '5 minutes' WHERE id=$1",
        [row.id],
      );
      return row;
    });
    if (!item) break;
    try {
      let providerId: string | null = null;
      if (item.payload.kind === 'contract') {
        providerId = await sendContract(item);
      } else if (item.payload.kind === 'verification') {
        providerId = await sendVerification(item);
      } else if (item.payload.kind === 'billing')
        await service.billingEvent(item.payload);
      else await cleanupObjects(item.payload.paths);
      await service.pool.query(
        "UPDATE findi.auto_outbox SET state='enviado',sent_at=now(),last_error=NULL,provider_id=$2 WHERE id=$1",
        [item.id, providerId],
      );
      sent++;
    } catch (e) {
      if (item.payload.kind === 'billing')
        console.warn(
          item.attempts + 1 >= 12
            ? 'BILLING_RETRIES_EXHAUSTED'
            : 'BILLING_RECONCILE_FAILED',
          item.attempts + 1,
        );
      const error =
        e instanceof Error &&
        /^MAIL_(NOT_CONFIGURED|PROVIDER_\d+)$/.test(e.message)
          ? e.message
          : 'DELIVERY_FAILED';
      await service.pool.query(
        "UPDATE findi.auto_outbox SET state='fallido',last_error=$2,available_at=now()+least(360, power(2,least(attempts,8))) * interval '1 minute' WHERE id=$1",
        [item.id, error],
      );
      failed++;
    }
  }
  return { sent, failed };
}
export async function maintenance(service: AutoService) {
  await pruneTraffic(service);
  // Keep unused expired codes reviewable for evidence received on time.
  await service.pool.query(
    `UPDATE findi.store_reviews SET status='expirado'
     WHERE status IN ('esperando','avisado') AND expires_at<=now()`,
  );
  await service.pool.query(
    "UPDATE findi.auto_quotes SET state='vencida' WHERE state='abierta' AND expires_at<=now()",
  );
  await service.pool.query(
    "DELETE FROM findi.auto_media m WHERE private AND target_type='solicitud' AND created_at<now()-interval '24 hours' AND NOT EXISTS(SELECT 1 FROM findi.auto_quotes q WHERE q.id=m.target_id)",
  );
  await service.tx(async (c) => {
    const old = (
      await c.query(
        "SELECT id FROM findi.auto_quotes WHERE state<>'abierta' AND coalesce(closed_at,expires_at)<now()-interval '90 days' FOR UPDATE",
      )
    ).rows.map((q) => q.id);
    if (old.length) {
      await c.query(
        "DELETE FROM findi.auto_media WHERE (target_type='solicitud' AND target_id=ANY($1::uuid[])) OR (target_type='respuesta' AND target_id IN (SELECT id FROM findi.auto_recipients WHERE quote_id=ANY($1::uuid[])))",
        [old],
      );
      await c.query(
        'DELETE FROM findi.auto_responses WHERE recipient_id IN (SELECT id FROM findi.auto_recipients WHERE quote_id=ANY($1::uuid[]))',
        [old],
      );
      await c.query('DELETE FROM findi.auto_quotes WHERE id=ANY($1::uuid[])', [
        old,
      ]);
    }
  });
  await service.pool.query(
    "DELETE FROM findi.auto_outbox WHERE state IN ('enviado','cancelado') AND created_at<now()-interval '90 days'",
  );
  await service.pool.query(
    "DELETE FROM findi.auto_events WHERE created_at<now()-interval '90 days'",
  );
  await service.pool.query(
    "DELETE FROM findi.auto_branch_daily WHERE day < (now() AT TIME ZONE 'America/Santiago')::date-364",
  );
  return dispatchOutbox(service);
}
