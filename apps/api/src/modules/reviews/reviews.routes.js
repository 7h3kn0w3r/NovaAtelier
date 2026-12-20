/**
 * Reviews module — rating + review with verified-purchase detection.
 * Verified purchases are auto-approved (trustworthy source); unverified
 * reviews go to the moderation queue (PENDING) for admin review.
 * Product denormalised rating aggregates are recomputed after every change.
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { reviewSchema } from '../../../../../packages/shared/validation.js';

async function hasPurchased(userId, productId) {
  const order = await prisma.order.findFirst({
    where: {
      userId,
      status: { not: 'CANCELLED' },
      items: { some: { productId } },
    },
    select: { id: true },
  });
  return Boolean(order);
}

async function recomputeProductRating(productId) {
  const agg = await prisma.review.groupBy({
    by: ['productId'],
    where: { productId, status: 'APPROVED' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const data = agg.length
    ? { ratingAvg: Math.round((agg[0]._avg.rating ?? 0) * 100) / 100, ratingCount: agg[0]._count._all }
    : { ratingAvg: 0, ratingCount: 0 };
  await prisma.product.update({ where: { id: productId }, data });
}

const router = Router();

router.post('/', requireAuth, validateBody(reviewSchema), asyncHandler(async (req, res) => {
  const { productId, rating, title, body } = req.body;
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, isActive: true } });
  if (!product || !product.isActive) throw errors.notFound('Product not found');

  const existing = await prisma.review.findUnique({
    where: { productId_userId: { productId, userId: req.user.id } },
  });
  if (existing) throw errors.conflict('You have already reviewed this product');

  const isVerified = await hasPurchased(req.user.id, productId);
  const review = await prisma.review.create({
    data: {
      productId, userId: req.user.id, rating, title, body,
      isVerifiedPurchase: isVerified,
      status: isVerified ? 'APPROVED' : 'PENDING',
    },
  });
  await recomputeProductRating(productId);

  return ok(res, {
    id: review.id,
    rating: review.rating,
    title: review.title,
    body: review.body,
    status: review.status,
    isVerifiedPurchase: review.isVerifiedPurchase,
    message: isVerified
      ? 'Thanks! Your verified review is live.'
      : 'Thanks! Your review is pending moderation and will appear once approved.',
  }, undefined, 201);
}));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { userId: req.user.id },
    include: { product: { select: { name: true, slug: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return ok(res, reviews.map((r) => ({
    id: r.id, rating: r.rating, title: r.title, body: r.body,
    status: r.status, isVerifiedPurchase: r.isVerifiedPurchase,
    product: r.product, createdAt: r.createdAt,
  })));
}));

export const reviewRoutes = router;
export { recomputeProductRating, hasPurchased };
