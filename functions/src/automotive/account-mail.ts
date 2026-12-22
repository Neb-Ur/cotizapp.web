import { setTimeout as delay } from 'node:timers/promises';
import { getAuth } from 'firebase-admin/auth';
import type { AutoService, Actor } from './service.js';
import { email, hash, problem } from './domain.js';
import { deliver } from './resend.js';
import {
  AUTH_EMAIL_CONTENT,
  EMAIL_SITE_URL,
  renderTrovioEmail,
} from '../lib/email-template.js';

function continuation(value: unknown) {
  const next =
    typeof value === 'string' &&
    value.length <= 512 &&
    /^\/(?!\/)/.test(value) &&
    !/[\\\u0000-\u0020]/.test(value)
      ? value
      : '/cuenta';
  return EMAIL_SITE_URL + '/verificar-correo?next=' + encodeURIComponent(next);
}

// Only a verified ID token supplies the recipient of a confirmation.
// Recovery always returns the same acknowledgement, including for unknown accounts.
export async function accountMail(
  service: AutoService,
  body: any,
  actor?: Actor,
  auth = getAuth(),
  send = deliver,
  correcting = false,
) {
  const started = Date.now();
  if (
    correcting &&
    (!actor ||
      actor.verified ||
      !actor.authenticatedAt ||
      Date.now() / 1000 - actor.authenticatedAt > 300)
  )
    return problem(
      'RECENT_LOGIN_REQUIRED',
      'Vuelve a iniciar sesión antes de corregir tu correo.',
      403,
    );
  const to = email(actor && !correcting ? actor.email : body?.email);
  if (correcting && to === actor?.email.toLowerCase())
    return problem('EMAIL_UNCHANGED', 'Ingresa una dirección diferente.');
  const accepted = { accepted: true };
  if (actor?.verified) return accepted;
  if (
    !process.env.TROVIO_RESEND_API_KEY ||
    process.env.TROVIO_RESEND_ENABLED !== 'true'
  )
    return problem(
      'MAIL_UNAVAILABLE',
      'Correo temporalmente no disponible.',
      503,
    );

  const type = actor ? 'verifyEmailTemplate' : 'resetPasswordTemplate';
  // A unique, opaque reservation limits repeats across function instances.
  // Never persist the account address, action link or code in this log.
  const fingerprint = hash(type + ':' + to);
  const row = await service.one(
    `INSERT INTO findi.auto_outbox(event_key,email,subject,payload,state,available_at)
     VALUES ($1,'','','{"kind":"account_mail"}','enviando',now()+interval '60 seconds')
     ON CONFLICT(event_key) DO UPDATE SET available_at=now()+interval '60 seconds',
       state='enviando',created_at=now(),sent_at=NULL,provider_id=NULL
     WHERE findi.auto_outbox.available_at<=now() RETURNING id,created_at`,
    ['auth/' + fingerprint],
  );
  if (!row && actor)
    return problem(
      'MAIL_COOLDOWN',
      'Espera un minuto antes de volver a solicitar el correo.',
      429,
    );
  if (row) {
    let providerId: string | null = null;
    try {
      const user = actor
        ? await auth.getUser(actor.uid)
        : await auth.getUserByEmail(to);
      if (
        !user.disabled &&
        user.email &&
        user.email.toLowerCase() === (actor?.email.toLowerCase() ?? to) &&
        !(actor && user.emailVerified)
      ) {
        const settings = { url: continuation(body?.next) };
        const actionUrl = correcting
          ? await auth.generateVerifyAndChangeEmailLink(
              user.email,
              to,
              settings,
            )
          : actor
            ? await auth.generateEmailVerificationLink(user.email, settings)
            : await auth.generatePasswordResetLink(user.email);
        const template = AUTH_EMAIL_CONTENT[type];
        const content = renderTrovioEmail({
          ...template,
          actionUrl,
          introduction: template.introduction.map((line) =>
            line.replaceAll('%EMAIL%', () => to),
          ),
        });
        providerId = await send(
          {
            id: row.id + '-' + row.created_at.getTime(),
            email: to,
            subject: template.subject,
          },
          content,
        );
      }
    } catch (err: any) {
      if (err?.code !== 'auth/user-not-found')
        console.warn(
          'ACCOUNT_MAIL_FAILED',
          type,
          /^MAIL_PROVIDER_\d+$/.test(err?.message)
            ? err.message
            : 'UNAVAILABLE',
        );
    }
    await service.pool.query(
      `UPDATE findi.auto_outbox SET state=CASE WHEN $2::text IS NULL THEN 'cancelado' ELSE 'enviado' END,
        provider_id=$2,sent_at=CASE WHEN $2::text IS NOT NULL THEN now() END
        WHERE id=$1 AND date_trunc('milliseconds', created_at)=$3`,
      [row.id, providerId, row.created_at],
    );
    if (actor && !providerId)
      return problem(
        'MAIL_UNAVAILABLE',
        'No se pudo enviar el correo. Actualiza tu sesión y vuelve a intentarlo.',
        503,
      );
  }
  if (!actor) await delay(Math.max(0, 2000 - (Date.now() - started)));
  return accepted;
}
