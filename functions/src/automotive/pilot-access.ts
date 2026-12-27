import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type Request, type Response } from 'express';

const duration = 12 * 60 * 60 * 1000;
const attemptWindow = 15 * 60 * 1000;
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );

function safePath(value: unknown) {
  return typeof value === 'string' &&
    /^\/(?![\\/])[^\\\x00-\x20\x7f]*$/.test(value) &&
    !value.startsWith('/api/pilot-access')
    ? value
    : '/';
}

function accessPage(
  res: Response,
  destination: string,
  message = '',
  status = 403,
) {
  return res.status(status).type('html')
    .send(`<!doctype html><html lang="es"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>Acceso privado | Trovio</title>
    <link rel="icon" type="image/svg+xml" href="/assets/trovio-mark.svg?v=3">
<style>body{margin:0;background:#f5f7f8;color:#17252d;font:16px system-ui,sans-serif;min-height:100dvh;display:grid;place-items:center}main{box-sizing:border-box;width:min(420px,calc(100% - 32px));padding:32px;background:#fff;border:1px solid #dce3e7;border-radius:16px}img{width:56px;height:auto}h1{font-size:24px;margin:24px 0 10px}p{line-height:1.5;color:#526472}label{display:block;font-size:14px;font-weight:600;margin:24px 0 8px}input,button{box-sizing:border-box;width:100%;min-height:48px;border-radius:8px;font:inherit}input{border:1px solid #9cabb4;padding:12px;letter-spacing:.15em}button{margin-top:16px;border:0;background:#075e51;color:#fff;font-weight:700;cursor:pointer}input:focus-visible,button:focus-visible{outline:3px solid #68a99d;outline-offset:3px}.error{color:#a51e28}</style>
    </head><body><main><img src="/assets/trovio-mark.svg?v=3" alt="Trovio"><h1>Acceso privado</h1><p>Estamos preparando Trovio. Ingresa el código de acceso para continuar.</p>
    <form method="post" action="/api/pilot-access"><input type="hidden" name="next" value="${escape(destination)}"><label for="code">Código de acceso</label><input id="code" name="code" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required autofocus>${message ? `<p class="error" role="alert">${escape(message)}</p>` : ''}<button type="submit">Ingresar</button></form><p><a href="/terminos-condiciones">Términos</a> · <a href="/privacidad">Privacidad</a> · <a href="/contacto">Contacto</a></p></main></body></html>`);
}

export function pilotAccess(raw: string, privateAccess = 'true') {
  // Only an explicit false opens the site. The secret stores credentials only.
  if (privateAccess === 'false') return express.Router();
  const config = JSON.parse(raw);
  if (
    !/^\d{6}$/.test(config.code) ||
    typeof config.signingKey !== 'string' ||
    config.signingKey.length < 64
  )
    throw new Error('PILOT_ACCESS_CONFIGURATION_INVALID');
  const router = express.Router();
  const attempts = new Map<string, { count: number; until: number }>();
  const digest = (value: string) =>
    createHmac('sha256', config.signingKey).update(value).digest('hex');
  const equal = (a: string, b: string) =>
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  function authorized(req: Request) {
    const token =
      req.headers.cookie
        ?.split(';')
        .map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith('__session='))
        ?.slice(10) || '';
    const [expires, nonce, signature, extra] = token.split('.');
    return (
      !extra &&
      /^\d+$/.test(expires || '') &&
      Number(expires) > Date.now() &&
      /^[a-f0-9]{32}$/.test(nonce || '') &&
      /^[a-f0-9]{64}$/.test(signature || '') &&
      equal(signature, digest(`${expires}.${nonce}.${config.code}`))
    );
  }
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.locals.pilotAccess = true;
    next();
  });
  router.post(
    '/api/pilot-access',
    express.urlencoded({ extended: false, limit: '2kb' }),
    (req, res) => {
      const destination = safePath(req.body?.next);
      const now = Date.now();
      for (const [key, entry] of attempts)
        if (entry.until <= now) attempts.delete(key);
      const key = req.ip || 'unknown';
      const entry = attempts.get(key) || {
        count: 0,
        until: now + attemptWindow,
      };
      if (entry.count >= 5) {
        res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
        return accessPage(
          res,
          destination,
          'Demasiados intentos. Vuelve a intentar en unos minutos.',
          429,
        );
      }
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!equal(digest(code), digest(config.code))) {
        entry.count++;
        attempts.set(key, entry);
        return accessPage(
          res,
          destination,
          'Código incorrecto. Intenta nuevamente.',
        );
      }
      attempts.delete(key);
      const payload = `${now + duration}.${randomBytes(16).toString('hex')}`;
      res.cookie(
        '__session',
        `${payload}.${digest(`${payload}.${config.code}`)}`,
        {
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/',
          maxAge: duration,
        },
      );
      res.redirect(303, destination);
    },
  );
  router.use((req, res, next) => {
    if (['/api/health', '/health'].includes(req.path) || authorized(req))
      return next();
    // Keep both method and path exact. Never expose a router prefix.
    if ((['GET', 'HEAD'].includes(req.method) &&
          ['/terminos-condiciones', '/privacidad', '/contacto'].includes(req.path)) ||
        (req.method === 'POST' && req.path === '/api/auto/support')) {
      res.locals.publicPilotInfo = true;
      return next();
    }
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/auto/') ||
      req.path === '/config'
    )
      return res.status(403).json({
        ok: false,
        error: {
          code: 'PILOT_ACCESS_REQUIRED',
          message: 'Ingresa el código de acceso para continuar.',
        },
      });
    return accessPage(res, safePath(req.originalUrl));
  });
  return router;
}
