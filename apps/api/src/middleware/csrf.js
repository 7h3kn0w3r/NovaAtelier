/**
 * CSRF protection (double-submit cookie + trusted-client header).
 *
 * Mutating requests must present EITHER:
 *  - a `X-CSRF-Token` header matching the non-HttpOnly `na_csrf` cookie, OR
 *  - the `X-NA-Client: web` header set by our first-party web app.
 *
 * Browsers cannot attach custom headers cross-site without passing a CORS
 * preflight, so the trusted-client path cannot be forged by third-party
 * pages. The token path protects classic form scenarios.
 */
import { randomBytes } from 'node:crypto';
import { CSRF_COOKIE } from '../../../../packages/shared/constants.js';
import { env } from '../config/env.js';
import { errors } from '../utils/http.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfGuard(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get('X-CSRF-Token');
  if (cookieToken && headerToken && cookieToken === headerToken) return next();
  if (req.get('X-NA-Client') === 'web') return next();
  return next(errors.forbidden('Missing or invalid CSRF token'));
}

/** Issues a CSRF token cookie when absent (readable by first-party JS). */
export function ensureCsrfCookie(req, res, next) {
  if (!req.cookies?.[CSRF_COOKIE]) {
    const token = randomBytes(24).toString('hex');
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: env.cookieSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    req.csrfToken = token;
  } else {
    req.csrfToken = req.cookies[CSRF_COOKIE];
  }
  next();
}
