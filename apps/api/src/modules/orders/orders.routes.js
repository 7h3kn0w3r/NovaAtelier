/**
 * Orders module: checkout (transactional, oversell-proof), order history,
 * tracking and cancellation with stock restoration.
 *
 * Concurrency strategy: inside ONE interactive transaction each cart line
 * performs an atomic conditional decrement:
 *   UPDATE ProductVariant SET stock = stock - qty WHERE id = ? AND stock >= qty
 * (Prisma updateMany with a stock gte guard). If zero rows are affected the
 * transaction rolls back — no locks held, portable across SQLite and
 * PostgreSQL, no oversell possible.
 *
 * Payment: two clearly-separated methods.
 *  - COD: Payment stays PENDING; captured on delivery (admin transition).
 *  - SIM_CARD: a SIMULATION of an online card charge (no real gateway, no
 *    real money, no PAN/CVV persistence). Authorization is simulated
 *    deterministically BEFORE the order is created; a decline aborts
 *    checkout with HTTP 402 and nothing is persisted.
 *
 * Coupons: discount is validated and computed ONLY here (backend), inside
 * the same transaction that creates the order.
 */
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { checkoutSchema } from '../../../../../packages/shared/validation.js';
import {
  ORDER_CANCELLABLE, FREE_SHIPPING_THRESHOLD_CENTS, FLAT_SHIPPING_CENTS, SIM_CARD_DECLINE_SUFFIXES,
} from '../../../../../packages/shared/constants.js';
import { findActiveCart, computeTotals } from '../cart/cart.routes.js';
import { findCouponByCode, assertCouponApplicable, computeCouponDiscount } from '../coupons/coupons.routes.js';

/* ------------------------- simulated card payments -------------------- */

/** Luhn checksum — the same sanity check a real acquirer runs on the PAN. */
function luhnValid(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Simulated Payment Gateway authorization (STRIKINGLY labeled: simulation).
 * Deterministic outcomes modelled on public test-card conventions:
 *   4242 4242 4242 4242 → approved
 *   any number ending 0002 → declined (card_declined)
 *   any number ending 9995 → declined (insufficient_funds)
 *   any number ending 0069 → declined (expired_card)
 * Plus real-world checks: Luhn checksum + card expiry must be in the future.
 * NEVER persists the full number or CVC — only the last four digits inside
 * the transaction reference.
 */
export function simulateCardAuthorization(card) {
  const digits = card.number.replace(/\D/g, '');
  const last4 = digits.slice(-4);

  if (!luhnValid(digits)) {
    throw errors.paymentDeclined('Payment declined (simulated): invalid card number — failed the Luhn checksum');
  }
  const [mm, yy] = card.expiry.split('/').map((v) => Number.parseInt(v, 10));
  const expiry = new Date(Date.UTC(2000 + yy, mm, 1)); // first day of the expiry month
  if (expiry.getTime() <= Date.now()) {
    throw errors.paymentDeclined('Payment declined (simulated): card is expired');
  }
  if (SIM_CARD_DECLINE_SUFFIXES.includes(last4)) {
    const reason = last4 === '9995' ? 'insufficient_funds' : last4 === '0069' ? 'expired_card' : 'card_declined';
    throw errors.paymentDeclined(
      `Payment declined (simulated): ${reason}. Try the approved test card 4242 4242 4242 4242.`,
      { simulated: true, reason },
    );
  }
  return {
    approved: true,
    last4,
    transactionRef: `SIM-${last4}-${randomBytes(4).toString('hex').toUpperCase()}`,
  };
}

/* --------------------------------- service ------------------------------ */

async function generateOrderNumber(tx, placedAt) {
  const prefix = `NA-${placedAt.getFullYear()}${String(placedAt.getMonth() + 1).padStart(2, '0')}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = String(1000 + Math.floor(Math.random() * 9000));
    const candidate = `${prefix}-${suffix}`;
    const clash = await tx.order.findUnique({ where: { orderNumber: candidate }, select: { id: true } });
    if (!clash) return candidate;
  }
  return `${prefix}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function checkout({ user, body }) {
  const cart = await findActiveCart({ userId: user.id });
  if (!cart || cart.items.length === 0) throw errors.badRequest('Your cart is empty');
  const totals = computeTotals(cart);

  // validate stock BEFORE entering the transaction (fast fail) — final
  // authority is the atomic decrement inside the transaction
  for (const item of cart.items) {
    if (!item.variant.product.isActive) throw errors.conflict(`${item.variant.product.name} is no longer available`);
    if (item.variant.stock < item.quantity) {
      throw errors.conflict(`Only ${item.variant.stock} × ${item.variant.product.name} (${item.variant.size ?? 'one size'}, ${item.variant.color}) left in stock`);
    }
  }

  // resolve shipping address (saved or inline)
  let address = null;
  if (body.addressId) {
    address = await prisma.address.findFirst({ where: { id: body.addressId, userId: user.id } });
    if (!address) throw errors.badRequest('Address not found in your address book');
  } else if (body.address) {
    address = body.address;
  } else {
    throw errors.badRequest('A shipping address is required');
  }

  // ---- coupons: validate against the subtotal (backend is the authority).
  // The transaction re-checks the usage limit before incrementing usedCount.
  let coupon = null;
  if (body.couponCode) {
    coupon = await findCouponByCode(body.couponCode);
    assertCouponApplicable(coupon, totals.subtotal);
  }
  const discount = coupon ? computeCouponDiscount(coupon, totals.subtotal) : 0;

  // ---- simulated payment authorization happens BEFORE anything is
  // persisted: a decline must not create an order or touch stock
  const simAuthorization = body.paymentMethod === 'SIM_CARD'
    ? simulateCardAuthorization(body.card)
    : null;

  const placedAt = new Date();
  const finalTotal = totals.subtotal + totals.shippingFee - discount;

  const order = await prisma.$transaction(async (tx) => {
    // 1. atomic conditional stock decrements — the oversell guard
    for (const item of cart.items) {
      const updated = await tx.productVariant.updateMany({
        where: { id: item.variantId, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (updated.count === 0) {
        throw errors.conflict(`${item.variant.product.name} just sold out — please review your cart`);
      }
    }

    // 2. coupon re-validation + redemption INSIDE the transaction
    //    (concurrent shoppers cannot exceed the usage limit)
    if (coupon) {
      const fresh = await tx.coupon.findUnique({ where: { id: coupon.id } });
      if (!fresh || !fresh.isActive || (fresh.usageLimit != null && fresh.usedCount >= fresh.usageLimit)) {
        throw errors.conflict('This coupon just reached its usage limit');
      }
      await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
    }

    const orderNumber = await generateOrderNumber(tx, placedAt);

    const created = await tx.order.create({
      data: {
        orderNumber,
        userId: user.id,
        status: 'CONFIRMED', // COD: confirmed now, cash on delivery · SIM_CARD: authorized + paid above
        subtotal: totals.subtotal,
        shippingFee: totals.shippingFee,
        discount,
        total: finalTotal,
        currency: 'USD',
        contactEmail: user.email,
        contactPhone: address.phone,
        shippingName: address.fullName,
        shippingLine1: address.line1,
        shippingLine2: address.line2 ?? null,
        shippingCity: address.city,
        shippingState: address.state ?? null,
        shippingPostalCode: address.postalCode,
        shippingCountry: address.country,
        customerNotes: body.customerNotes ?? null,
        placedAt,
        items: {
          create: cart.items.map((item) => ({
            productId: item.variant.productId,
            variantId: item.variantId,
            productName: item.variant.product.name, // snapshot — order stays historically accurate
            productSlug: item.variant.product.slug,
            sku: item.variant.sku,
            size: item.variant.size,
            color: item.variant.color,
            imageUrl: item.variant.product.images[0]?.url ?? null,
            unitPrice: item.variant.product.price,
            quantity: item.quantity,
            lineTotal: item.variant.product.price * item.quantity,
          })),
        },
      },
      include: { items: true, payment: true },
    });

    // 3. payment record — COD: pending until delivery · SIM_CARD: paid now
    await tx.payment.create({
      data: {
        orderId: created.id,
        method: body.paymentMethod,
        status: simAuthorization ? 'PAID' : 'PENDING',
        amount: finalTotal,
        ...(simAuthorization
          ? { paidAt: new Date(), transactionRef: simAuthorization.transactionRef }
          : {}),
      },
    });

    // 4. coupon redemption ledger row (one coupon per order)
    if (coupon) {
      await tx.couponRedemption.create({
        data: { couponId: coupon.id, orderId: created.id, userId: user.id, amount: discount },
      });
    }

    await tx.cart.update({ where: { id: cart.id }, data: { status: 'CONVERTED' } });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

    return created;
  });

  // PURCHASE interactions (post-commit; tracking must not break checkout)
  try {
    await prisma.interaction.createMany({
      data: cart.items.map((item) => ({
        userId: user.id, productId: item.variant.productId, eventType: 'PURCHASE', source: 'order',
      })),
    });
  } catch { /* non-fatal */ }

  return getOrderForUser(user.id, order.orderNumber);
}

export async function listOrders({ user, page = 1, pageSize = 10 }) {
  const where = { userId: user.id };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        payment: { select: { status: true, method: true } },
        items: { select: { imageUrl: true, productName: true, quantity: true, lineTotal: true } },
      },
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    orders: orders.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      total: o.total,
      currency: o.currency,
      placedAt: o.placedAt,
      itemCount: o.items.reduce((a, i) => a + i.quantity, 0),
      paymentStatus: o.payment?.status ?? null,
      firstImage: o.items[0]?.imageUrl ?? null,
      items: o.items.slice(0, 3),
    })),
  };
}

export async function getOrderForUser(userId, orderNumber) {
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      items: true,
      payment: true,
      couponRedemption: { include: { coupon: { select: { code: true, description: true } } } },
    },
  });
  if (!order || order.userId !== userId) throw errors.notFound('Order not found');
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    discount: order.discount,
    total: order.total,
    currency: order.currency,
    contactEmail: order.contactEmail,
    contactPhone: order.contactPhone,
    shipping: {
      name: order.shippingName,
      line1: order.shippingLine1,
      line2: order.shippingLine2,
      city: order.shippingCity,
      state: order.shippingState,
      postalCode: order.shippingPostalCode,
      country: order.shippingCountry,
    },
    customerNotes: order.customerNotes,
    placedAt: order.placedAt,
    cancelledAt: order.cancelledAt,
    cancelReason: order.cancelReason,
    payment: order.payment
      ? { method: order.payment.method, status: order.payment.status, amount: order.payment.amount, paidAt: order.payment.paidAt, transactionRef: order.payment.transactionRef }
      : null,
    coupon: order.couponRedemption
      ? { code: order.couponRedemption.coupon.code, amount: order.couponRedemption.amount }
      : null,
    items: order.items.map((i) => ({
      productName: i.productName,
      productSlug: i.productSlug,
      sku: i.sku,
      size: i.size,
      color: i.color,
      imageUrl: i.imageUrl,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
    })),
  };
}

export async function cancelOrder({ user, orderNumber, reason }) {
  const order = await prisma.order.findUnique({ where: { orderNumber }, include: { items: true, payment: true } });
  if (!order || order.userId !== user.id) throw errors.notFound('Order not found');
  if (!ORDER_CANCELLABLE.includes(order.status)) {
    throw errors.conflict(`Orders that are ${order.status.toLowerCase()} can no longer be cancelled — contact support`);
  }

  await prisma.$transaction(async (tx) => {
    // restore stock for every line
    for (const item of order.items) {
      if (item.variantId) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        }).catch(() => {});
      }
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason ?? 'Cancelled by customer' },
    });
    if (order.payment && order.payment.status === 'PENDING') {
      await tx.payment.update({
        where: { id: order.payment.id },
        data: { status: 'FAILED', failureReason: 'Order cancelled before payment collection' },
      });
    }
  });

  return getOrderForUser(user.id, orderNumber);
}

/* -------------------------------- controller ----------------------------- */

const router = Router();
router.use(requireAuth);

router.post('/checkout', validateBody(checkoutSchema), asyncHandler(async (req, res) => {
  const order = await checkout({ user: req.user, body: req.body });
  return ok(res, order, undefined, 201);
}));

router.get('/', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(20, Math.max(1, Number.parseInt(req.query.pageSize ?? '10', 10) || 10));
  const result = await listOrders({ user: req.user, page, pageSize });
  return ok(res, result.orders, { total: result.total, page: result.page, pageSize: result.pageSize, totalPages: result.totalPages });
}));

router.get('/:orderNumber', asyncHandler(async (req, res) => {
  const order = await getOrderForUser(req.user.id, req.params.orderNumber);
  return ok(res, order);
}));

router.post('/:orderNumber/cancel', asyncHandler(async (req, res) => {
  const order = await cancelOrder({ user: req.user, orderNumber: req.params.orderNumber, reason: req.body?.reason });
  return ok(res, order);
}));

export const orderRoutes = router;
