import { AutoService } from './service.js';
import { SITE } from './domain.js';
import { cleanupObjects } from './media.js';

export interface MailTransport {
  send(message: {
    to: string;
    subject: string;
    text: string;
    key: string;
  }): Promise<string>;
}
/** TODO (owner decision, 2026-12-04): configure transactional email later.
 * Firebase Authentication already sends verification/recovery emails. Quote
 * notifications stay in the application's inbox; no fake email delivery occurs.
 */
export function mailStatus() {
  return {
    configured: false,
    provider: 'pending',
    todo: 'transactional_email',
  };
}
export async function dispatchOutbox(
  service: AutoService,
  transport?: MailTransport,
) {
  let sent = 0,
    failed = 0;
  for (let i = 0; i < 30; i++) {
    const item = await service.tx(async (c) => {
      const row = await service.one(
        "SELECT * FROM findi.auto_outbox WHERE (state IN ('pendiente','fallido') OR (state='enviando' AND available_at<now())) AND available_at<=now() AND attempts<12 AND ($1::boolean OR payload->>'kind'='cleanup') ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",
        [!!transport],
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
      if (item.payload.quoteId && item.payload.kind === 'reminder') {
        const q = await service.one(
          "SELECT id FROM findi.auto_quotes WHERE id=$1 AND state='abierta' AND expires_at>now()",
          [item.payload.quoteId],
        );
        if (!q) {
          await service.pool.query(
            "UPDATE findi.auto_outbox SET state='cancelado' WHERE id=$1",
            [item.id],
          );
          continue;
        }
      }
      let providerId = '';
      if (item.payload.kind === 'cleanup')
        await cleanupObjects(item.payload.paths);
      else {
        let path = item.payload.path || '/mis-solicitudes';
        if (item.payload.kind === 'invitation') {
          const inv = await service.one(
            'SELECT * FROM findi.auto_invitations WHERE id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()',
            [item.payload.invitationId],
          );
          if (!inv) {
            await service.pool.query(
              "UPDATE findi.auto_outbox SET state='cancelado' WHERE id=$1",
              [item.id],
            );
            continue;
          }
          path = `/invitacion?token=${encodeURIComponent(service.inviteToken(inv))}`;
        }
        const message = `${item.payload.message || 'Hay una actualización en tu cuenta de Trovio.'}\n\n${SITE}${path}\n\nIngresa para consultar los detalles. Trovio nunca solicita tu contraseña por correo.\nAyuda: ${SITE}/contacto`;
        providerId = await transport!.send({
          to: item.email,
          subject: item.subject,
          text: message,
          key: item.event_key,
        });
      }
      await service.pool.query(
        "UPDATE findi.auto_outbox SET state='enviado',sent_at=now(),provider_id=$2,last_error=NULL WHERE id=$1",
        [item.id, providerId],
      );
      sent++;
    } catch (e) {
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
  await service.pool.query(
    "UPDATE findi.auto_quotes SET state='vencida' WHERE state='abierta' AND expires_at<=now()",
  );
  await service.pool.query(
    "UPDATE findi.auto_outbox o SET state='cancelado' WHERE o.state IN ('pendiente','fallido') AND o.payload ? 'quoteId' AND NOT EXISTS(SELECT 1 FROM findi.auto_quotes q WHERE q.id::text=o.payload->>'quoteId' AND q.state='abierta' AND q.expires_at>now())",
  );
  await service.pool.query(
    "UPDATE findi.auto_outbox o SET state='cancelado' WHERE o.state IN ('pendiente','fallido') AND o.payload->>'kind'='invitation' AND NOT EXISTS(SELECT 1 FROM findi.auto_invitations i JOIN findi.auto_applications a ON a.id=i.application_id WHERE i.id::text=o.payload->>'invitationId' AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() AND a.state='aprobada')",
  );
  const pending = (
    await service.pool.query(
      "SELECT r.id,r.store_id,q.id AS quote_id,u.email FROM findi.auto_recipients r JOIN findi.auto_quotes q ON q.id=r.quote_id JOIN findi.stores s ON s.id=r.store_id JOIN findi.users u ON u.id=s.owner_id WHERE r.state='pendiente' AND q.state='abierta' AND q.expires_at>now() AND q.created_at<now()-interval '24 hours' AND s.auto_status='activo'",
    )
  ).rows;
  for (const r of pending)
    await service.notice(
      service.pool,
      `reminder:${r.id}`,
      r.email,
      'Recuerda responder tu consulta de repuestos en Trovio',
      {
        kind: 'reminder',
        quoteId: r.quote_id,
        path: `/mi-negocio/cotizaciones/${r.id}`,
      },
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
  return dispatchOutbox(service);
}
