/** Auth HTTP layer: cookies, headers, response envelopes. */
import { SESSION_COOKIE, CSRF_COOKIE, GUEST_COOKIE } from '../../../../../packages/shared/constants.js';
import { env } from '../../config/env.js';
import { ok, asyncHandler } from '../../utils/http.js';
import { randomBytes } from 'node:crypto';
import * as service from './auth.service.js';
import { mergeGuestCart } from '../cart/cart.routes.js';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.cookieSecure,
  path: '/',
};

export const register = asyncHandler(async (req, res) => {
  const { token, expiresAt, user } = await service.register(req.body, {
    ip: req.ip, userAgent: req.get('user-agent'),
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
  // issue a CSRF token alongside the session
  const csrf = randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'lax', secure: env.cookieSecure, path: '/', maxAge: 7 * 86_400_000 });
  return ok(res, { user, csrfToken: csrf }, undefined, 201);
});

export const login = asyncHandler(async (req, res) => {
  const { token, expiresAt, user } = await service.login(req.body, {
    ip: req.ip, userAgent: req.get('user-agent'),
  });
  // a guest cart built before login migrates into the account cart
  const guestSession = req.cookies?.[GUEST_COOKIE] ?? null;
  if (guestSession) await mergeGuestCart(user.id, guestSession).catch(() => {});
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
  const csrf = randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'lax', secure: env.cookieSecure, path: '/', maxAge: 7 * 86_400_000 });
  return ok(res, { user, csrfToken: csrf });
});

export const logout = asyncHandler(async (req, res) => {
  await service.logout(req.cookies?.[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions, maxAge: 0 });
  return ok(res, { loggedOut: true });
});

export const me = asyncHandler(async (req, res) => {
  return ok(res, { user: req.user, csrfToken: req.csrfToken });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await service.requestPasswordReset(req.body);
  return ok(res, result);
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await service.resetPassword(req.body);
  return ok(res, result);
});

export const csrf = asyncHandler(async (req, res) => {
  return ok(res, { csrfToken: req.csrfToken });
});
