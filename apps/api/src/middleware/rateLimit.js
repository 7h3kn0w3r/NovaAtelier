/** Rate limiting for sensitive endpoints (uses express-rate-limit). */
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const windowMs = env.rateLimitWindowMin * 60 * 1000;

/** Stricter limiter for login / register / password reset. */
export const authLimiter = rateLimit({
  windowMs,
  limit: env.rateLimitAuthMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' } },
});

/** Lenient global limiter as abuse backstop. */
export const globalLimiter = rateLimit({
  windowMs,
  limit: env.rateLimitGlobalMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' } },
});
