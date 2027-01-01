import {catalogSchedule} from './catalog-schedule.js';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { sqlPool, databaseSecrets } from './database/pool.js';
import { AutoService } from './automotive/service.js';
import { createAutoApp } from './automotive/http.js';
import { publicPages } from './automotive/pages.js';
import { MercadoPagoBilling } from './automotive/billing.js';
import { dispatchOutbox, maintenance } from './automotive/outbox.js';
const firebase = getApps()[0] || initializeApp();
const secrets = [
  ...databaseSecrets(),
  'FINDI_R2_ACCESS_KEY_ID',
  'FINDI_R2_SECRET_ACCESS_KEY',
  'TROVIO_MERCADOPAGO_TOKEN',
];
function billingProvider() {
  const token = process.env['TROVIO_MERCADOPAGO_TOKEN'];
  return token && token !== 'disabled'
    ? new MercadoPagoBilling(token, fetch, {
        collector: process.env.TROVIO_MP_COLLECTOR || '',
        application: process.env.TROVIO_MP_APPLICATION || '',
        mode:
          process.env.TROVIO_MP_WEBHOOK_ENABLED === 'true' &&
          !!process.env.TROVIO_MP_WEBHOOK_SECRET &&
          process.env.TROVIO_MP_WEBHOOK_SECRET !== 'disabled' &&
          (process.env.TROVIO_MP_MODE === 'card' ||
            process.env.TROVIO_MP_MODE === 'both' ||
            process.env.TROVIO_MP_MODE === 'hosted')
            ? process.env.TROVIO_MP_MODE
            : 'off',
        publicKey: process.env.TROVIO_MP_PUBLIC_KEY,
        basicTestEnabled: process.env.COTIZAPP_BASIC_TEST === 'true',
        templates: {
          crecimiento: process.env.TROVIO_MP_GROWTH_PLAN,
          profesional: process.env.TROVIO_MP_PRO_PLAN,
        },
      })
    : undefined;
}
let pending: ReturnType<typeof initialize> | undefined;
async function initialize() {
  const service = new AutoService(await sqlPool(), billingProvider());
  const app = createAutoApp(
    service,
    (token) => getAuth(firebase).verifyIdToken(token, true),
    process.env['TROVIO_PILOT_GATE'] || '{}',
    process.env.TROVIO_MP_WEBHOOK_ENABLED === 'true' &&
      process.env.TROVIO_MP_WEBHOOK_SECRET !== 'disabled'
      ? process.env.TROVIO_MP_WEBHOOK_SECRET
      : undefined,
  );
  app.use(publicPages(service));
  return app;
}
export const api = onRequest(
  {
    region: 'southamerica-west1',
    cors: false,
    maxInstances: 10,
    memory: '1GiB',
    concurrency: 4,
    secrets: [
      ...secrets,
      ...(process.env.TROVIO_RESEND_ENABLED === 'true' ? ['TROVIO_RESEND_API_KEY'] : []),
      'TROVIO_PILOT_GATE',
      'TROVIO_TRAFFIC_KEY',
      ...(process.env.TROVIO_MP_WEBHOOK_ENABLED === 'true'
        ? ['TROVIO_MP_WEBHOOK_SECRET']
        : []),
    ],
  },
  async (req, res) => {
    try {
      pending ||= initialize();
      const app = await pending;
      app(req, res);
    } catch {
      pending = undefined;
      res.status(503).json({
        ok: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message:
            'El servicio no está disponible temporalmente. Conserva tus cambios e intenta nuevamente.',
        },
      });
    }
  },
);
export const automotiveMaintenance = onSchedule(
  {
    region: 'southamerica-east1',
    schedule: '*/5 * * * *',
    timeoutSeconds: 270,
    timeZone: 'America/Santiago',
    memory: '512MiB',
    maxInstances: 1,
    secrets: [...secrets, ...(process.env.TROVIO_RESEND_ENABLED === 'true' ? ['TROVIO_RESEND_API_KEY'] : [])],
  },
  async (event) => {
    const service = new AutoService(await sqlPool(), billingProvider());
    try {
      await service.syncSubscriptions();
    } finally {
      if (new Date(event.scheduleTime).getUTCMinutes() % 15 === 0)
        await maintenance(service);
      else if (process.env.TROVIO_RESEND_ENABLED === 'true')
        await dispatchOutbox(service, true);
    }
  },
);

export const catalogSync = catalogSchedule('cotizapp-d71c8');
