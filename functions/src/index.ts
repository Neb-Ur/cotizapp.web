import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { sqlPool, databaseSecrets } from './database/pool.js';
import { AutoService } from './automotive/service.js';
import { createAutoApp } from './automotive/http.js';
import { publicPages } from './automotive/pages.js';
import { MercadoPagoBilling } from './automotive/billing.js';
import { maintenance } from './automotive/outbox.js';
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
    ? new MercadoPagoBilling(token)
    : undefined;
}
let pending: ReturnType<typeof initialize> | undefined;
async function initialize() {
  const service = new AutoService(await sqlPool(), billingProvider());
  const app = createAutoApp(
    service,
    (token) => getAuth(firebase).verifyIdToken(token, true),
    process.env['TROVIO_PILOT_GATE'] || '{}',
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
    secrets: [...secrets, 'TROVIO_PILOT_GATE'],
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
    schedule: 'every 15 minutes',
    timeZone: 'America/Santiago',
    memory: '512MiB',
    maxInstances: 1,
    secrets,
  },
  async () => {
    const service = new AutoService(await sqlPool(), billingProvider());
    await maintenance(service);
    await service.syncSubscriptions();
  },
);
