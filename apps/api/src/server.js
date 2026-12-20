/**
 * Nova Atelier — Express API entrypoint.
 * Modular monolith: each domain module owns its routes/controller/service/
 * repository split. This file only wires middleware + mounts routers.
 */
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { securityHeaders, corsMiddleware } from './middleware/security.js';
import { globalLimiter } from './middleware/rateLimit.js';
import { csrfGuard, ensureCsrfCookie } from './middleware/csrf.js';
import { resolveAuth } from './middleware/auth.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';
import { prisma } from './config/prisma.js';
import { cache } from './config/cache.js';
import { GUEST_COOKIE } from '../../../packages/shared/constants.js';

import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/users.routes.js';
import { productRoutes } from './modules/products/products.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { brandRoutes } from './modules/brands/brands.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { orderRoutes } from './modules/orders/orders.routes.js';
import { wishlistRoutes } from './modules/wishlist/wishlist.routes.js';
import { reviewRoutes } from './modules/reviews/reviews.routes.js';
import { interactionRoutes } from './modules/interactions/interactions.routes.js';
import { recommendationRoutes } from './modules/recommendations/recommendations.routes.js';
import { searchRoutes } from './modules/search/search.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { seoRoutes } from './modules/seo/seo.routes.js';
import { blogRoutes } from './modules/blog/blog.routes.js';
import { couponRoutes } from './modules/coupons/coupons.routes.js';

const app = express();

app.set('trust proxy', 1); // behind the Caddy gateway
app.disable('x-powered-by');

app.use(securityHeaders);
app.use(corsMiddleware);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, _res, next) => {
  req.id = randomUUID().slice(0, 8);
  next();
});
// anonymous first-party identity for guest personalisation
app.use((req, res, next) => {
  if (!req.cookies?.[GUEST_COOKIE]) {
    const guestId = randomUUID();
    res.cookie(GUEST_COOKIE, guestId, {
      httpOnly: false, sameSite: 'lax', secure: env.cookieSecure, path: '/', maxAge: 365 * 86_400_000,
    });
    req.cookies = { ...(req.cookies ?? {}), [GUEST_COOKIE]: guestId };
  }
  next();
});
app.use(globalLimiter);
app.use(ensureCsrfCookie);
app.use(resolveAuth);
app.use(csrfGuard);

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, data: { status: 'ok', db: 'up', uptime: Math.round(process.uptime()), cache: cache.stats() } });
  } catch {
    res.status(503).json({ success: false, error: { code: 'DB_DOWN', message: 'Database unavailable' } });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/brands', brandRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/interactions', interactionRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/seo', seoRoutes);
app.use('/api/blog', blogRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

import { pathToFileURL } from 'node:url';

const isMain = typeof process.argv[1] === 'string'
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

// Only bind a port when executed directly (node src/server.js).
// Test suites import the app without binding.
if (isMain) {
  const server = app.listen(env.port, () => {
    logger.info('Nova Atelier API listening', {
      port: env.port,
      env: env.nodeEnv,
      weights: env.recommenderWeights,
      cache: cache.driver,
    });
  });

  async function shutdown(signal) {
    logger.info('Shutting down', { signal });
    server.close(async () => {
      await prisma.$disconnect().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

export default app;
