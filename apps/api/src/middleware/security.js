/**
 * Security headers + CORS. CORS allows the configured first-party origins
 * with credentials (for direct localhost:3000 -> :3001 development); the
 * sandbox preview and production run same-origin behind the gateway.
 */
import cors from 'cors';
import { env } from '../config/env.js';

export function securityHeaders(_req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set('X-DNS-Prefetch-Control', 'off');
  res.set('Cross-Origin-Resource-Policy', 'same-site');
  if (env.cookieSecure) {
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export const corsMiddleware = cors({
  origin(origin, callback) {
    // No origin = same-origin request via gateway, curl, or server-to-server.
    if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
    return callback(null, false); // deny silently, no CORS headers -> browser blocks
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-NA-Client'],
});
