/**
 * Interactions module — the behavioural event stream feeding the
 * recommendation engine. Works for authenticated users AND guests
 * (first-party cookie session id). Tracking failures never break UX.
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { validateBody } from '../../middleware/validate.js';
import { interactionSchema } from '../../../../../packages/shared/validation.js';

const router = Router();

router.post('/', validateBody(interactionSchema), asyncHandler(async (req, res) => {
  const { productId, eventType, source } = req.body;
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, isActive: true } });
  if (!product || !product.isActive) throw errors.notFound('Product not found');

  const userId = req.user?.id ?? null;
  const sessionId = req.cookies?.na_guest ?? null;
  if (!userId && !sessionId) {
    // nothing to attribute to yet — the client bootstraps the guest cookie
    return ok(res, { recorded: false, reason: 'no viewer identity' });
  }

  await prisma.interaction.create({ data: { userId, sessionId, productId, eventType, source } });
  return ok(res, { recorded: true, eventType }, undefined, 201);
}));

export const interactionRoutes = router;
