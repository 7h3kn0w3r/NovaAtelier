/**
 * Coupons & promotions module.
 *
 * SECURITY INVARIANT: the discount is ALWAYS computed and validated by the
 * backend. The validate endpoint returns a preview for the UI; checkout
 * re-validates inside the database transaction and is the only authority.
 *
 * Coupon rules supported:
 *  - PERCENT (1..100%) with an optional max-discount cap in cents
 *  - FIXED amount in cents
 *  - minimum subtotal requirement (cents)
 *  - expiry timestamp
 *  - total usage limit (usedCount / usageLimit)
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { validateBody } from '../../middleware/validate.js';
import { couponValidateSchema } from '../../../../../packages/shared/validation.js';

/**
 * Resolve a coupon by its code (case-insensitive, codes stored uppercase).
 * @returns {Promise<object|null>} the coupon row or null
 */
export async function findCouponByCode(code) {
  if (!code) return null;
  return prisma.coupon.findUnique({ where: { code: String(code).trim().toUpperCase() } });
}

/**
 * Validate that a resolved coupon can be applied to a subtotal (cents).
 * Throws a typed ApiError with a distinct code per failure reason so the
 * UI (and the exam answer) can explain exactly WHY a coupon was rejected.
 * @param {object} coupon - coupon row
 * @param {number} subtotal - cart subtotal in cents
 */
export function assertCouponApplicable(coupon, subtotal) {
  if (!coupon) throw errors.notFound('Coupon code not found');
  if (!coupon.isActive) throw errors.gone('This coupon is no longer active');
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    throw errors.gone(`This coupon expired on ${coupon.expiresAt.toISOString().slice(0, 10)}`);
  }
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw errors.conflict('This coupon has been fully redeemed');
  }
  if (subtotal < coupon.minSubtotal) {
    throw errors.conflict(
      `This coupon requires a minimum subtotal of ${(coupon.minSubtotal / 100).toFixed(2)}`,
      { code: 'COUPON_MIN_SUBTOTAL', minSubtotal: coupon.minSubtotal },
    );
  }
}

/**
 * Compute the discount (cents) a coupon yields for a subtotal.
 * Pure function — shared by the preview endpoint AND checkout so both can
 * never disagree.
 * @param {object} coupon - { type, value, maxDiscount }
 * @param {number} subtotal - cart subtotal in cents
 * @returns {number} discount in cents (0 <= discount <= subtotal)
 */
export function computeCouponDiscount(coupon, subtotal) {
  let discount;
  if (coupon.type === 'PERCENT') {
    discount = Math.floor((subtotal * coupon.value) / 100);
    if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
  } else {
    discount = coupon.value; // FIXED cents
  }
  // never negative, never more than the subtotal itself
  return Math.max(0, Math.min(discount, subtotal));
}

/** Public preview shape used by the checkout UI. */
function couponPreview(coupon, subtotal) {
  return {
    code: coupon.code,
    description: coupon.description ?? null,
    type: coupon.type,
    value: coupon.value,
    minSubtotal: coupon.minSubtotal,
    expiresAt: coupon.expiresAt ?? null,
    discount: computeCouponDiscount(coupon, subtotal),
    subtotal,
    totalAfterDiscount: subtotal - computeCouponDiscount(coupon, subtotal),
  };
}

const router = Router();

/**
 * POST /api/coupons/validate — preview a coupon against a subtotal.
 * Public (guests can check codes too); applying it at checkout re-validates.
 */
router.post('/validate', validateBody(couponValidateSchema), asyncHandler(async (req, res) => {
  const { code, subtotal } = req.body;
  const coupon = await findCouponByCode(code);
  assertCouponApplicable(coupon, subtotal);
  return ok(res, couponPreview(coupon, subtotal));
}));

export const couponRoutes = router;
