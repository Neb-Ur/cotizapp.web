import {sellerAds,adPrices,adFeed,adAdmin,bannerImage,countAds} from './ads.js';
import {external,externalFrom} from './external.js';
import { changeRating, ratings, submitRating } from './customer-reviews.js';
import { accountMail } from './account-mail.js';
import { photo, reviews, requestReview, decide } from './verification.js';
import { legalVersion } from './terms.js';
import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import cors from 'cors';
import { AutoService, type Actor } from './service.js';
import { AutoMedia } from './media.js';
import {
  AutoError,
  TERMS_VERSION,
  SYSTEMS,
  SUGGESTIONS,
  requireFields,
  problem,
  text,
} from './domain.js';
import { verifiedEvent } from './billing-webhook.js';
import { pilotAccess } from './pilot-access.js';
import { recordTraffic, trafficReport, visitorAddress } from './traffic.js';
import { branches } from './branches.js';
import { BUSINESS, SELLER_PLANS } from './seller-plans.js';
import { mailStatus } from './outbox.js';
import {
  IMAGE_CONTENT_TYPES,
  MAX_IMAGE_BYTES,
  ImageStorageError,
} from '../services/image-storage.service.js';

export type TokenVerifier = (token: string) => Promise<{
  uid: string;
  email?: string;
  email_verified?: boolean;
  firebase?: { sign_in_second_factor?: string };
}>;
export function createAutoApp(
  service: AutoService,
  verify: TokenVerifier,
  pilotConfig?: string,
  webhookSecret?: string,
  trafficKey = process.env['TROVIO_TRAFFIC_KEY'],
) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Verify webhook signatures independently of pilot access.
  app.post(
    '/api/auto/billing/webhook',
    express.json({ limit: '32kb' }),
    async (req, res) => {
      if (!webhookSecret || !service.billing) return res.sendStatus(503);
      const event = verifiedEvent(req, webhookSecret);
      if (!event) return res.sendStatus(401);
      try {
        await service.pool.query(
          "INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES($1,'','',$2) ON CONFLICT(event_key) DO NOTHING",
          [
            'billing:' + event.key,
            event.id
              ? { kind: 'billing', ...event }
              : { kind: 'billing_reconcile' },
          ],
        );
        return res.sendStatus(200);
      } catch {
        console.warn('BILLING_WEBHOOK_RETRY', event.type);
        return res.sendStatus(503);
      }
    },
  );
  if (pilotConfig !== undefined)
    app.use(pilotAccess(pilotConfig, process.env['TROVIO_PRIVATE_ACCESS']));
  app.use(
    cors({
      origin(origin, cb) {
        cb(
          null,
          !origin ||
            [
              'https://trovio.cl',
              'https://www.trovio.cl',
              'https://cotizapp-d71c8.web.app',
              'https://cotizapp-d71c8.firebaseapp.com',
              'http://localhost:5010',
              'http://127.0.0.1:5010',
            ].includes(origin),
        );
      },
      allowedHeaders: ['Authorization', 'Content-Type'],
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );
  app.use(['/api/auto/reports','/auto/reports'],express.json({limit:'4mb'}));
  app.use(['/api/auto/admin/external','/auto/admin/external'],express.json({limit:'1mb'}));
  app.use(['/api/auto/business/ads','/auto/business/ads'],express.json({limit:'3mb'}));
  app.use(express.json({ limit: '256kb' }));
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  const router = express.Router();
  const media = new AutoMedia(service);
  const counters = new Map<string, { count: number; until: number }>();
  const limited =
    (scope: string, max = 120) =>
    (req: Request, res: Response, next: NextFunction) => {
      const key = scope + ':' + req.ip;
      const now = Date.now();
      let entry = counters.get(key);
      if (!entry || entry.until < now) {
        entry = { count: 0, until: now + 3600000 };
        counters.set(key, entry);
      }
      if (++entry.count > max) {
        res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
        return res.status(429).json({
          ok: false,
          error: {
            code: 'RATE_LIMIT',
            message: 'Espera antes de volver a intentar. Conserva tus cambios.',
          },
        });
      }
      if (counters.size > 10000)
        for (const [k, v] of counters) if (v.until < now) counters.delete(k);
      next();
    };
  const actor = (res: Response) => res.locals['actor'] as Actor;
  const auth =
    (terms = true, privacy = false) =>
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authorization = req.get('Authorization') || '';
        if (!/^Bearer \S+$/.test(authorization))
          problem('AUTH_REQUIRED', 'Inicia sesión para continuar.', 401);
        const decoded = await verify(authorization.slice(7)).catch(() =>
          problem('AUTH_INVALID', 'Tu sesión venció. Vuelve a ingresar.', 401),
        );
        if (!decoded?.email)
          problem('AUTH_EMAIL', 'La cuenta necesita un correo.', 403);
        const profile = await service.one(
          'SELECT * FROM findi.users WHERE id=$1',
          [decoded.uid],
        );
        if (
          profile &&
          !privacy &&
          (profile.account_status !== 'activo' || profile.processing_blocked)
        )
          problem(
            'ACCOUNT_BLOCKED',
            'Tu cuenta está restringida. Puedes consultar privacidad y soporte.',
            423,
          );
        if (
          profile &&
          profile.role !== 'admin' &&
          decoded.email_verified &&
          profile.email !== decoded.email
        ) {
          await service.pool.query(
            'UPDATE findi.users SET email=$2,updated_at=now() WHERE id=$1',
            [decoded.uid, decoded.email],
          );
        }
        const a: Actor = {
          uid: decoded.uid,
          email: decoded.email!,
          verified: decoded.email_verified === true,
          admin:
            profile?.role === 'admin' &&
            decoded.email_verified === true &&
            profile.email.toLowerCase() === decoded.email?.toLowerCase(),
          profile,
          secondFactor: decoded.firebase?.sign_in_second_factor,
        };
        res.locals['actor'] = a;
        res.set('Cache-Control', 'private, no-store');
        if (terms && profile?.auto_terms_version !== TERMS_VERSION)
          problem(
            'TERMS_REQUIRED',
            'Acepta las condiciones del nuevo Trovio para continuar.',
            428,
          );
        next();
      } catch (e) {
        next(e);
      }
    };
  const admin = (req: Request, res: Response, next: NextFunction) => {
    const a = actor(res);
    if (!a.admin)
      return next(
        new AutoError(
          'ADMIN_REQUIRED',
          'Acceso administrativo requerido.',
          403,
        ),
      );
    if (process.env['REQUIRE_ADMIN_MFA'] === 'true' && !a.secondFactor)
      return next(
        new AutoError(
          'MFA_REQUIRED',
          'Usa tu segundo factor para entrar a administración.',
          403,
        ),
      );
    next();
  };
  const run =
    (fn: (req: Request, res: Response) => Promise<any> | any) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve()
        .then(() => fn(req, res))
        .then((data) => {
          if (!res.headersSent) res.json({ ok: true, data });
        })
        .catch(next);
    };
  router.use(limited('general', 1200));
  router.get('/ads/prices',run((req,res)=>{res.set('Cache-Control','public,max-age=60');return adPrices(service);}));
  router.post('/business/ads',auth(),limited('seller-ads',60),run((req,res)=>sellerAds(service,actor(res),req.body??{})));
  router.get('/ads',run((req,res)=>{res.set('Cache-Control','no-store');return adFeed(service,req.query);}));
  router.post('/ads/metrics',limited('ad-count',120),run(req=>countAds(service,req.body??{})));
  router.post('/admin/ads',auth(),admin,limited('manage-ads',180),run((req,res)=>adAdmin(service,actor(res),req.body??{})));
  router.put('/media/banner/:kind/:id',auth(),admin,limited('ad-image',40),express.raw({type:IMAGE_CONTENT_TYPES,limit:5242880}),
    run((req,res)=>bannerImage(actor(res),req.params.kind,req.body,req.get('Content-Type')||'')));
  router.get('/ratings',run(req=>ratings(service,'public',req.query)));
  router.get('/ratings/mine',auth(),run((req,res)=>ratings(service,'mine',req.query,actor(res))));
  router.get('/external-photos/:id/:size?',(_req,res)=>{res.sendStatus(404);});
  router.post('/admin/external',auth(),admin,limited('external-admin',160),run((req,res)=>external(service,actor(res),req.body??{})));
  router.get('/inventory/ratings',auth(),run((req,res)=>ratings(service,'seller',req.query,actor(res))));
  router.get('/admin/ratings',auth(),admin,run((req,res)=>ratings(service,'admin',req.query,actor(res))));
  router.post('/ratings',auth(),limited('rating',12),run((req,res)=>submitRating(service,actor(res),req.body??{})));
  router.post('/ratings/:id',auth(),limited('rating-change',30),run((req,res)=>changeRating(service,actor(res),req.params.id,req.body??{})));
  router.post('/admin/ratings/:id',auth(),admin,run((req,res)=>changeRating(service,actor(res),req.params.id,req.body??{},true)));
  router.get('/inventory/verification',auth(),run((_,res)=>reviews(service,actor(res))));
  router.post('/inventory/verification',auth(),limited('verify-business',12),run((req,res)=>requestReview(service,actor(res),req.body)));
  router.get('/admin/verifications',auth(),admin,run((req,res)=>reviews(service,actor(res),true,req.query)));
  router.post('/admin/verifications',auth(),admin,limited('verify-admin',80),run((req,res)=>decide(service,actor(res),req.body)));
  router.put('/media/profile/:kind/:id',auth(),limited('store-image',40),express.raw({type:IMAGE_CONTENT_TYPES,limit:MAX_IMAGE_BYTES}),run((req,res)=>{
    if(!Buffer.isBuffer(req.body))return problem('INVALID_IMAGE','Selecciona una imagen.',400);
    return photo(service,actor(res),req.params.kind,req.params.id,req.body,(req.get('Content-Type')||'').split(';')[0]);
  }));
  router.delete('/profile-images/:kind/:id',auth(),run((req,res)=>photo(service,actor(res),req.params.kind,req.params.id)));
  router.get('/profile-images',auth(),run(async(_,res)=>(await service.pool.query("SELECT id,kind,encode(thumb,'base64') AS preview FROM findi.store_images WHERE owner_id=$1",[actor(res).uid])).rows));
  router.get('/admin/profile-images/:store',auth(),admin,run(async(req,res)=>{
    await service.audit(actor(res),'view_verification_images',req.params.store);
    return (await service.pool.query("SELECT id,kind,encode(image,'base64') AS preview FROM findi.store_images WHERE store_id=$1",[req.params.store])).rows;
  }));
  router.get('/store-images/:id',run(async(req,res)=>{
    const img=await service.one(`SELECT m.image FROM findi.store_images m JOIN findi.stores s ON s.id=m.store_id WHERE m.id=$1 AND m.kind IN ('logo','portada','adicional') AND ${service.eligible()} AND ${service.approved()}`,[req.params.id]);
    if(!img)return problem('NOT_FOUND','Imagen no disponible.',404);
    res.set('Cache-Control','private, no-store').type('image/webp').send(Buffer.from(img.image));
  }));
  router.get(
    '/config',
    run(async () => {
      const vehicles = await service.vehicleOptions();
      const filterVehicles = (await service.pool.query(
        "SELECT DISTINCT p.vehicle_make AS make,p.vehicle_model AS model,p.details->'modelsByMake' AS pairs"+externalFrom+" AND p.vehicle_make<>''"
      )).rows;
      const territories = (
        await service.pool.query(
          'SELECT region,commune,cities FROM findi.auto_territories ORDER BY code',
        )
      ).rows;
      const communes = territories
        .map((t) => t.commune as string)
        .sort((a, b) => a.localeCompare(b, 'es'));
      return {
        version: 'automotive-mvp-v2',
        makes: [...new Set(vehicles.map((v: any) => v.make))],
        vehicles,filterVehicles,
        termsVersion: TERMS_VERSION,
        sellerPlans: service.sellerPlans(),
        businessMonthlyClp: service.salesEnabled ? BUSINESS.monthlyClp : undefined,
        communes,
        territories,
        systems: SYSTEMS,
        suggestions: SUGGESTIONS,
        limits: {
          lines: 10,
          recipients: 5,
          photos: SELLER_PLANS[0].photoLimit,
          donorPhotos: 3,
        },
        mail: mailStatus(),
      };
    }),
  );
  router.post(
    '/catalog',
    limited('search', 300),
    run((req) => {
      requireFields(req.body?.consent === 'visits-v1');
      return service.catalog(req.query, {
        exclude: String(req.body.exclude ?? ''),
      });
    }),
  );
  router.get(
    '/catalog',
    run((req) => service.catalog(req.query)),
  );
  router.get(
    '/parts/:id',
    run((req) => service.part(req.params['id'])),
  );
  router.get(
    '/donors/:id',
    run((req) => service.donor(req.params['id'])),
  );
  router.get(
    '/stores',
    run((req) => service.stores(req.query)),
  );
  router.get(
    '/stores/:id',
    run((req) => service.store(req.params['id'])),
  );
  router.post(
    '/support',
    limited('support', 8),
    run((req) => service.support(req.body ?? {})),
  );
  router.get(
    '/admin/support', auth(), admin,
    run((req,res) => service.supportInbox(actor(res),req.query)),
  );
  router.patch(
    '/admin/support/:id', auth(), admin,
    run((req,res) => service.changeSupport(actor(res),req.params['id'],req.body?.state)),
  );
  router.get(
    '/account',
    auth(false, true),
    run((_req, res) => service.account(actor(res))),
  );
  router.post(
    '/account/verify-email',
    limited('verify-email', 12),
    auth(false),
    run((req,res) => accountMail(service, req.body, actor(res))),
  );
  router.post(
    '/account/reset-password',
    limited('reset-password', 8),
    run((req) => accountMail(service, req.body)),
  );
  router.post(
    '/account/register',
    auth(false),
    run((req, res) => {
      requireFields(req.body?.legalVersion === legalVersion, 'Actualiza la página para aceptar los términos vigentes.');
      return service.register(actor(res), req.body);
    }),
  );
  router.get(
    '/account/export',
    auth(false, true),
    limited('export', 12),
    run((_req, res) => service.export(actor(res))),
  );
  router.post(
    '/account/delete',
    auth(false, true),
    run((req, res) => {
      requireFields(
        req.body.confirm === true,
        'Confirma la solicitud de eliminación.',
      );
      return service.deletion(actor(res));
    }),
  );
  router.post('/business/founder-seen', auth(), run((_,res)=>service.acknowledgeFounder(actor(res))));
  router.post(
    '/business/plans-seen',
    auth(),
    run((_req, res) => service.acknowledgePlans(actor(res))),
  );
  router.post(
    '/business/register',
    auth(),
    limited('business-register', 12),
    run((req, res) => {
      requireFields(req.body?.legalVersion === legalVersion, 'Actualiza la página para aceptar los términos vigentes.');
      return service.registerBusiness(actor(res), req.body);
    }),
  );
  router.all(
    [
      '/applications',
      '/invitation',
      '/invitation/accept',
      '/admin/applications/:id',
      '/admin/stores/:id/verification',
    ],
    run(() =>
      problem(
        'ONBOARDING_RETIRED',
        'El registro de negocios ahora es directo. Crea tu negocio desde Publicar mi negocio.',
        410,
      ),
    ),
  );
  for (const [verb, path, action] of [
    ['post', '/inventory/parts', 'piece'],
    ['get', '/inventory/contexts', 'contexts'],
    ['get', '/inventory/branches', 'list'],
    ['get', '/inventory/stock', 'stock'],
    ['get', '/inventory/metrics', 'metrics'],
    ['post', '/inventory/branches', 'create'],
    ['patch', '/inventory/branches/:branchId', 'edit'],
    ['get', '/inventory/members', 'members'],
    ['post', '/inventory/invites', 'invite'],
    ['post', '/invites/accept', 'accept'],
    ['delete', '/inventory/invites/:inviteId', 'cancel'],
    ['delete', '/inventory/branches/:branchId/members/:uid', 'revoke'],
    ['patch', '/inventory/branches/:branchId/members/:uid', 'role'],
    ['patch', '/inventory/parts/:partId/offers', 'offers'],
    ['post', '/inventory/parts/:partId/offers/:branchId/movements', 'movement'],
  ] as const)
    router[verb](
      path,
      auth(),
      run((req, res) =>
        branches(service, actor(res), action, {
          ...(verb === 'get' ? req.query : req.body),
          ...req.params,
        }),
      ),
    );
  router.get(
    '/inventory/statistics',
    auth(),
    run((_req, res) => service.statistics(actor(res))),
  );
  router.put(
    '/inventory/parts/:id/featured',
    auth(),
    run((req, res) =>
      service.featurePart(actor(res), req.params['id'], req.body?.enabled),
    ),
  );
  router.get(
    '/inventory',
    auth(),
    run((_req, res) => service.inventory(actor(res))),
  );
  router.post(
    '/inventory/billing/checkout',
    auth(),
    limited('billing', 12),
    run((req, res) => {
      const body = req.body;
      requireFields(body?.termsVersion === legalVersion, 'Actualiza la página y revisa las condiciones vigentes del plan.');
      requireFields(
        (body.beforeVerification === undefined || typeof body.beforeVerification === 'boolean') &&
        body?.recurringConsent === true &&
          Object.keys(body).every((k) =>
            [
              'planId',
              'recurringConsent',
              'termsVersion',
              'beforeVerification',
              'monthlyClp',
              'token',
              'device',
            ].includes(k),
          ) &&
          SELLER_PLANS.some(
            (p) => p.id === body.planId && p.monthlyClp === body.monthlyClp,
          ),
        'Revisa el monto y acepta la renovación mensual.',
      );
      return service.startSubscription(
        actor(res),
        body.planId,
        body.token === undefined
          ? undefined
          : { token: body.token, device: body.device },
        actor(res).email,
        body.beforeVerification === true,
      );
    }),
  );
  router.post(
    '/inventory/billing/refresh',
    auth(true, true),
    limited('billing', 60),
    run((_req, res) => service.refreshSubscription(actor(res))),
  );
  router.post(
    '/inventory/billing/cancel',
    auth(true, true),
    limited('billing', 12),
    run((_req, res) => service.refreshSubscription(actor(res), true)),
  );
  router.post(
    '/inventory/catalog',
    auth(),
    run((req, res) => service.changeCatalog(actor(res), req.body)),
  );
  router.put(
    '/inventory/catalog/:id',
    auth(),
    run((req, res) =>
      service.changeCatalog(actor(res), req.body, req.params['id']),
    ),
  );
  router.delete(
    '/inventory/catalog/:id',
    auth(),
    run((req, res) =>
      service.changeCatalog(actor(res), null, req.params['id'], true),
    ),
  );
  router.put(
    '/inventory/donors/:id',
    auth(),
    run((req, res) =>
      service.saveDonor(actor(res), { ...req.body, id: req.params['id'] }),
    ),
  );
  router.put(
    '/inventory/parts',
    auth(),
    run((req, res) =>
      service.saveParts(
        actor(res),
        req.body.parts,
        req.body.requireComplete === true,
      ),
    ),
  );
  router.delete(
    '/inventory/donors/:id',
    auth(),
    run((req, res) =>
      service.deleteInventory(
        actor(res),
        'auto',
        req.params['id'],
        req.body?.revision,
      ),
    ),
  );
  router.delete(
    '/inventory/parts/:id',
    auth(),
    run((req, res) =>
      service.deleteInventory(
        actor(res),
        'pieza',
        req.params['id'],
        req.body?.revision,
      ),
    ),
  );
  router.post(
    '/inventory/confirm',
    auth(),
    run((req, res) => service.confirmParts(actor(res), req.body.ids)),
  );
  router.put(
    '/inventory/profile',
    auth(),
    run((req, res) => service.saveProfile(actor(res), req.body)),
  );
  router.all(
    [
      '/quotes',
      '/quotes/*',
      '/inbox',
      '/inbox/*',
      '/admin/quotes/*',
      '/admin/outbox/retry',
      '/media/solicitud/*',
      '/media/respuesta/*',
    ],
    (_req, res) => {
      res.status(410).json({
        ok: false,
        error: {
          code: 'FEATURE_RETIRED',
          message: 'Esta función no está disponible.',
        },
      });
    },
  );
  router.put(
    '/media/:type/:target/:id',
    auth(),
    express.raw({ type: IMAGE_CONTENT_TYPES, limit: MAX_IMAGE_BYTES }),
    run((req, res) =>
      media.upload(
        actor(res),
        req.params['type'],
        req.params['target'],
        req.params['id'],
        req.body,
        (req.get('Content-Type') || '').split(';')[0],
      ),
    ),
  );
  router.get(
    '/media/:id',
    auth(),
    run(async (req, res) => {
      const image = await media.privateImage(actor(res), req.params['id']);
      res.type('image/webp').send(image);
    }),
  );
  router.delete(
    '/media/:id',
    auth(),
    run((req, res) => media.remove(actor(res), req.params['id'])),
  );
  router.post(
    '/reports',
    auth(),
    limited('reports', 6),
    run((req, res) => service.report(actor(res), req.body)),
  );
  router.get(
    '/admin/traffic',
    auth(),
    admin,
    run(() => trafficReport(service)),
  );
  router.post(
    '/traffic',
    limited('traffic', 300),
    run((req) =>
      recordTraffic(
        service,
        req.body,
        visitorAddress(req),
        req.get('user-agent') || '',
        trafficKey,
      ),
    ),
  );
  router.get(
    '/admin',
    auth(),
    admin,
    run((req, res) => service.adminOverview(actor(res),req.query)),
  );
  router.get(
    '/admin/billing/review',
    auth(),
    admin,
    run((_req, res) => service.billingReview(actor(res))),
  );
  router.post(
    '/admin/billing/stores/:id/case',
    auth(),
    admin,
    limited('billing-admin', 30),
    run((req, res) =>
      service.recordBillingCase(
        actor(res),
        req.params['id'],
        req.body?.reference,
        req.body?.ticket,
      ),
    ),
  );
  router.post(
    '/admin/billing/stores/:id/reconcile',
    auth(),
    admin,
    limited('billing-admin', 30),
    run((req, res) =>
      service.reconcileBilling(
        actor(res),
        req.params['id'],
        req.body?.remoteId,
      ),
    ),
  );
  router.post(
    '/admin/billing/events/:id/retry',
    auth(),
    admin,
    limited('billing-admin', 30),
    run((req, res) => service.retryBillingEvent(actor(res), req.params['id'])),
  );
  router.put(
    '/admin/stores/:id',
    auth(),
    admin,
    run((req, res) =>
      service.adminStore(actor(res), req.params['id'], req.body),
    ),
  );
  router.get('/admin/reports/:id/evidence', auth(), admin, run(async(req,res)=>{
    const report = await service.one("SELECT data->'evidence' AS photos FROM findi.auto_reports WHERE id::text=$1 AND data->>'kind'='fraud'",[req.params.id]);
    if (!report) return problem('NOT_FOUND','Denuncia no encontrada.',404);
    await service.audit(actor(res),'view_report_evidence',req.params.id);
    return report.photos;
  }));
  router.patch(
    '/admin/reports/:id',
    auth(),
    admin,
    run(async (req, res) => {
      await service.pool.query(
        "UPDATE findi.auto_reports SET state='resuelto' WHERE id=$1",
        [req.params['id']],
      );
      await service.audit(actor(res), 'resolve_report', req.params['id']);
      return { saved: true };
    }),
  );
  router.post(
    '/events',
    limited('events', 300),
    run(async (req) => {
      requireFields(
        ['search', 'view', 'contact', 'call', 'whatsapp'].includes(
          req.body.name,
        ),
      );
      const resource = text(req.body.resource, 160) || null;
      let branch = null;
      if (req.body.branchId) {
        const part = await service.part(resource || '');
        const offer = part.offers.find((o: any) => o.id === req.body.branchId);
        requireFields(
          offer &&
            ['view', 'call', 'whatsapp'].includes(req.body.name) &&
            (req.body.name !== 'whatsapp' || offer.whatsapp),
        );
        branch = offer.id;
      }
      await service.pool.query(
        'INSERT INTO findi.auto_events(name,resource,branch_id) VALUES($1,$2,$3)',
        [req.body.name, resource, branch],
      );
      return { recorded: true };
    }),
  );
  app.get(
    ['/api/health', '/health'],
    run(async () => {
      const schema = await service
        .one(
          `SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='findi' AND table_name='auto_parts' AND column_name='donor_id')
             AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='findi' AND table_name='stores' AND column_name='auto_responsible_rut') AS ready`,
        )
        .catch(() => null);
      if (!schema?.ready)
        problem(
          'SERVICE_NOT_READY',
          'El servicio está preparando su base de datos.',
          503,
        );
      return {
        status: 'ok',
        catalogSchema: 'automotive-mvp-v2',
        version: 'rfc-0001',
        release: process.env['TROVIO_RELEASE'] || 'local',
      };
    }),
  );
  app.get(
    ['/api/config', '/config'],
    run(() => ({
      dataMode: 'real',
      catalogSchema: 'automotive-mvp-v2',
      database: { provider: 'neon', schemaVariant: 'compact' },
    })),
  );
  app.use('/api/auto', router);
  app.use('/auto', router);
  app.use('/api', (_req, res) =>
    res.status(410).json({
      ok: false,
      error: {
        code: 'DOMAIN_RETIRED',
        message:
          'El servicio anterior fue retirado. Usa el catálogo de repuestos de Trovio.',
      },
    }),
  );
  app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    if (error?.code === '23505')
      error = new AutoError(
        'DATA_CONFLICT',
        'Estos datos ya están registrados. Revisa la operación antes de reintentar.',
        409,
      );
    const known =
      error instanceof AutoError || error instanceof ImageStorageError;
    const status = known
      ? error.status
      : error.type === 'entity.too.large'
        ? 413
        : error instanceof SyntaxError
          ? 400
          : 500;
    if (status === 500)
      console.error('AUTO_REQUEST_FAILED', error.code || error.name || 'ERROR');
    res.status(status).json({
      ok: false,
      error: {
        code: known
          ? error.code
          : status === 413
            ? 'PAYLOAD_TOO_LARGE'
            : 'REQUEST_FAILED',
        message: known
          ? error.message
          : status === 500
            ? 'No fue posible completar la operación. Conserva tus cambios e intenta nuevamente.'
            : 'Revisa el tamaño y formato de la solicitud.',
      },
    });
  });
  return app;
}
