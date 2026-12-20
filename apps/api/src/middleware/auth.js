/**
 * Authentication & authorization middleware.
 * Sessions are opaque random tokens stored server-side; the browser only
 * ever holds an HTTP-only cookie. Roles are ALWAYS re-checked here on the
 * backend — frontend role checks are cosmetic only.
 */
import { SESSION_COOKIE } from '../../../../packages/shared/constants.js';
import { errors, asyncHandler } from '../utils/http.js';
import { getSessionUser } from '../modules/auth/auth.service.js';

/** Resolves req.user (or null) from the session cookie. Rolls expiry. */
export const resolveAuth = asyncHandler(async (req, _res, next) => {
  req.user = null;
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const session = await getSessionUser(token);
    if (session) {
      req.user = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role,
      };
      req.sessionId = session.session.id;
    }
  }
  next();
});

export function requireAuth(req, _res, next) {
  if (!req.user) return next(errors.unauthorized('Please sign in to continue'));
  return next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(errors.unauthorized('Please sign in to continue'));
  if (req.user.role !== 'ADMIN') return next(errors.forbidden('Administrator access required'));
  return next();
}
