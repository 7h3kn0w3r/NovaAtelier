/** Recommendation endpoints — the storefront's intelligence layer. */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { validateBody } from '../../middleware/validate.js';
import { recommendationFeedbackSchema } from '../../../../../packages/shared/validation.js';
import * as service from './recommendations.service.js';
import { prisma } from '../../config/prisma.js';

const limitSchema = z.coerce.number().int().min(1).max(60).optional();

async function resolveProduct(req) {
  const { productId } = req.params;
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, isActive: true },
  });
  if (!product || !product.isActive) throw errors.notFound('Product not found');
  return product;
}

const router = Router();

router.get('/for-you', asyncHandler(async (req, res) => {
  const limit = limitSchema.parse(req.query.limit ?? 12);
  const includeOutOfStock = req.query.includeOutOfStock === 'true';
  const occasion = typeof req.query.occasion === 'string' ? req.query.occasion : null;
  const budgetMax = req.query.budgetMax ? z.coerce.number().int().min(0).max(1_000_000_00).parse(req.query.budgetMax) : null;
  const result = await service.getForYou({
    user: req.user,
    sessionId: req.cookies?.na_guest ?? null,
    limit,
    includeOutOfStock,
    occasion,
    budgetMax,
  });
  return ok(res, result.items, result.meta);
}));

router.get('/trending', asyncHandler(async (req, res) => {
  const limit = limitSchema.parse(req.query.limit ?? 12);
  const result = await service.getTrending({ limit });
  return ok(res, result.items, result.meta);
}));

router.get('/new-arrivals', asyncHandler(async (req, res) => {
  const limit = limitSchema.parse(req.query.limit ?? 12);
  const result = await service.getNewArrivals({ limit });
  return ok(res, result.items, result.meta);
}));

router.get('/recently-viewed', asyncHandler(async (req, res) => {
  const limit = limitSchema.parse(req.query.limit ?? 10);
  const excludeProductId = typeof req.query.exclude === 'string' ? req.query.exclude : null;
  const result = await service.getRecentlyViewed({
    user: req.user,
    sessionId: req.cookies?.na_guest ?? null,
    limit,
    excludeProductId,
  });
  return ok(res, result.items, result.meta);
}));

router.get('/similar/:productId', asyncHandler(async (req, res) => {
  await resolveProduct(req);
  const limit = limitSchema.parse(req.query.limit ?? 8);
  const result = await service.getSimilar(req.params.productId, { limit, user: req.user });
  return ok(res, result.items, result.meta);
}));

router.get('/complete-the-look/:productId', asyncHandler(async (req, res) => {
  await resolveProduct(req);
  const limit = limitSchema.parse(req.query.limit ?? 5);
  const result = await service.getCompleteTheLook(req.params.productId, { limit, user: req.user });
  return ok(res, result.items, result.meta);
}));

router.get('/frequently-bought-together/:productId', asyncHandler(async (req, res) => {
  await resolveProduct(req);
  const limit = limitSchema.parse(req.query.limit ?? 4);
  const result = await service.getFrequentlyBoughtTogether(req.params.productId, { limit, user: req.user });
  return ok(res, result.items, result.meta);
}));

router.post('/feedback', validateBody(recommendationFeedbackSchema), asyncHandler(async (req, res) => {
  const result = await service.recordFeedback({ ...req.body, user: req.user });
  return ok(res, result);
}));

export const recommendationRoutes = router;
