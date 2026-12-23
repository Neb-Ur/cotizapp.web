import type { AutoService, Connection } from './service.js';
import { EMAIL_SITE_URL, renderTrovioEmail } from '../lib/email-template.js';

const messages = {
  solicitud: [
    'Nueva solicitud de verificación',
    'Hay una nueva solicitud en el panel de verificación de negocios.',
  ],
  verificado: [
    'Tu negocio ha sido verificado',
    'Ya puedes publicar repuestos. Revisa tus borradores y decide cuáles publicar.',
  ],
  rechazado: [
    'Tu negocio no fue verificado',
    'No hemos podido verificar tu establecimiento. Consulta el motivo en tu panel.',
  ],
  suspendido: [
    'Tu negocio está suspendido',
    'Tu perfil y tus publicaciones ya no están visibles. Consulta el motivo en tu panel.',
  ],
} as const;
type Event = keyof typeof messages;

export async function verificationMail(
  service: AutoService,
  c: Connection,
  event: Event,
  id: string,
  owner: string,
) {
  if (process.env.TROVIO_RESEND_ENABLED !== 'true') return;
  const email =
    event === 'solicitud'
      ? process.env.TROVIO_REVIEW_EMAIL
      : (
          await service.one(
            "SELECT email FROM findi.users WHERE id=$1 AND account_status='activo' AND NOT processing_blocked",
            [owner],
            c,
          )
        )?.email;
  if (!email) return;
  await service.notice(
    c,
    'review/' + event + '/' + id,
    email,
    'Trovio · ' + messages[event][0],
    { kind: 'verification', event },
  );
}

export async function sendVerification(
  item: {
    id: string;
    email: string;
    subject: string;
    payload: { event: Event };
  },
  request = fetch,
) {
  const event = item.payload.event;
  const [title, body] = messages[event];
  const admin = event === 'solicitud';
  const content = renderTrovioEmail({
    subject: item.subject,
    title,
    introduction: [body],
    actionLabel: admin ? 'Revisar solicitudes' : 'Ver mi negocio',
    actionUrl: EMAIL_SITE_URL + (admin ? '/admin' : '/mi-negocio?tab=profile'),
    securityNote:
      'Ingresa únicamente en trovio.cl. Nunca compartas tu contraseña ni códigos de acceso.',
  });
  return deliver(item, content, request);
}

export async function deliver(
  item: {id: string; email: string; subject: string},
  content: ReturnType<typeof renderTrovioEmail>,
  request = fetch,
) {
  const key = process.env.TROVIO_RESEND_API_KEY;
  if (!key) throw Error('MAIL_NOT_CONFIGURED');
  const response = await request('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'trovio/' + item.id,
    },
    body: JSON.stringify({
      from: 'Trovio <verificaciones@trovio.cl>',
      to: [item.email],
      subject: item.subject,
      ...content,
    }),
  });
  if (!response.ok) throw Error('MAIL_PROVIDER_' + response.status);
  const data = (await response.json()) as { id?: string };
  if (!data.id) throw Error('MAIL_INVALID_RESPONSE');
  return data.id;
}

export async function sendContract(
  item: { id: string; email: string; subject: string; payload: { copy: string[] } },
  request = fetch,
) {
  return deliver(item, renderTrovioEmail({
    subject: item.subject,
    title: 'Confirmación de suscripción',
    introduction: [
      'Conserva esta copia. Consulta los cobros, la vigencia y la cancelación en Mi negocio, Suscripción. La publicación requiere que Trovio apruebe el negocio.',
      ...item.payload.copy,
    ],
    actionLabel: 'Gestionar suscripción',
    actionUrl: EMAIL_SITE_URL + '/mi-negocio?tab=subscription',
    securityNote: 'No envíes claves ni datos de tarjeta por correo.',
  }),request);
}
