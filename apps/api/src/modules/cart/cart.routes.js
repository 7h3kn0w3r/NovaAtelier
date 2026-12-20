/**
 * Cart module. Prices are NEVER stored on the cart — totals are always
 * recomputed from current product prices server-side (checkout re-validates
 * again inside the transaction).
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { cartItemSchema as sharedCartItemSchema, cartItemUpdateSchema as sharedCartUpdateSchema } from '../../../../../packages/shared/validation.js';
import { FREE_SHIPPING_THRESHOLD_CENTS, FLAT_SHIPPING_CENTS } from '../../../../../packages/shared/constants.js';

const MAX_QTY_PER_ITEM = 20;

/* ------------------------------ repository ----------------------------- */

async function findActiveCart({ userId, sessionId }) {
  if (userId) return prisma.cart.findUnique({ where: { userId }, include: CART_INCLUDE });
  if (sessionId) return prisma.cart.findUnique({ where: { sessionId }, include: CART_INCLUDE });
  return null;
}

const CART_INCLUDE = {
  items: {
    include: {
      variant: {
        include: {
          product: {
            include: {
              brand: { select: { name: true, slug: true } },
              images: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
            },
          },
        },
      },
    },
  },
};

async function getOrCreateCart({ userId, sessionId }) {
  const existing = await findActiveCart({ userId, sessionId });
  if (existing) {
    // cart revival: an ABANDONED-labelled or CONVERTED cart becomes ACTIVE again
    // the moment the shopper returns and adds something
    if (existing.status === 'ABANDONED' || existing.status === 'CONVERTED') {
      await prisma.cart.update({ where: { id: existing.id }, data: { status: 'ACTIVE' } }).catch(() => {});
      existing.status = 'ACTIVE';
    }
    return existing;
  }
  const data = userId ? { userId, status: 'ACTIVE' } : { sessionId, status: 'ACTIVE' };
  return prisma.cart.create({ data, include: CART_INCLUDE });
}

/** Merge guest cart into the user's cart at login (keeps both histories). */
export async function mergeGuestCart(userId, sessionId) {
  if (!sessionId) return;
  const guestCart = await prisma.cart.findUnique({ where: { sessionId }, include: { items: true } });
  if (!guestCart || guestCart.items.length === 0) return;
  const userCart = await prisma.cart.upsert({
    where: { userId },
    create: { userId, status: 'ACTIVE' },
    update: {},
  });
  for (const item of guestCart.items) {
    const existing = await prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId: userCart.id, variantId: item.variantId } },
    });
    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: Math.min(MAX_QTY_PER_ITEM, existing.quantity + item.quantity) },
      });
    } else {
      await prisma.cartItem.create({
        data: { cartId: userCart.id, variantId: item.variantId, quantity: item.quantity },
      });
    }
  }
  await prisma.cart.delete({ where: { id: guestCart.id } }); // cascades items
}

/* -------------------------------- service ------------------------------ */

function computeTotals(cart) {
  let subtotal = 0;
  let itemCount = 0;
  for (const item of cart?.items ?? []) {
    if (!item.variant.product.isActive) continue;
    subtotal += item.variant.product.price * item.quantity;
    itemCount += item.quantity;
  }
  const shippingFee = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;
  return { subtotal, shippingFee, total: subtotal + shippingFee, itemCount };
}

function mapCart(cart) {
  const totals = computeTotals(cart);
  return {
    id: cart?.id ?? null,
    items: (cart?.items ?? []).map((item) => ({
      id: item.id,
      variantId: item.variant.id,
      quantity: item.quantity,
      addedAt: item.addedAt,
      product: {
        id: item.variant.product.id,
        slug: item.variant.product.slug,
        name: item.variant.product.name,
        price: item.variant.product.price,
        image: item.variant.product.images[0]?.url ?? null,
        brand: item.variant.product.brand,
        isActive: item.variant.product.isActive,
      },
      variant: {
        id: item.variant.id,
        sku: item.variant.sku,
        size: item.variant.size,
        color: item.variant.color,
        stock: item.variant.stock,
      },
      lineTotal: item.variant.product.price * item.quantity,
      available: item.variant.product.isActive && item.variant.stock >= item.quantity,
    })),
    totals,
  };
}

async function recordInteraction(userId, sessionId, productId, eventType, source) {
  try {
    await prisma.interaction.create({ data: { userId, sessionId, productId, eventType, source } });
  } catch { /* tracking must never break commerce */ }
}

/* ------------------------------- controller ----------------------------- */

async function resolveViewer(req) {
  return {
    userId: req.user?.id ?? null,
    sessionId: req.cookies?.na_guest ?? null,
  };
}

const list = asyncHandler(async (req, res) => {
  const viewer = await resolveViewer(req);
  const cart = await findActiveCart(viewer);
  return ok(res, mapCart(cart));
});

const addItem = asyncHandler(async (req, res) => {
  const viewer = await resolveViewer(req);
  const { variantId, quantity } = req.body;

  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: { product: { select: { id: true, isActive: true, name: true } } },
  });
  if (!variant || !variant.product.isActive) throw errors.notFound('Product variant not found');
  if (variant.stock <= 0) throw errors.conflict('This variant is out of stock');
  if (quantity > variant.stock) throw errors.conflict(`Only ${variant.stock} left in stock`);

  const cart = await getOrCreateCart(viewer);
  const existing = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
  });
  const newQty = Math.min(MAX_QTY_PER_ITEM, (existing?.quantity ?? 0) + quantity);
  if (newQty > variant.stock) throw errors.conflict(`Only ${variant.stock} available (you already have ${existing?.quantity ?? 0} in your cart)`);

  if (existing) {
    await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: newQty } });
  } else {
    await prisma.cartItem.create({ data: { cartId: cart.id, variantId, quantity: newQty } });
  }
  await recordInteraction(viewer.userId, viewer.sessionId, variant.productId, 'CART_ADD', 'cart');

  const refreshed = await findActiveCart(viewer);
  return ok(res, mapCart(refreshed), undefined, 201);
});

const updateItem = asyncHandler(async (req, res) => {
  const viewer = await resolveViewer(req);
  const cart = await findActiveCart(viewer);
  if (!cart) throw errors.notFound('Cart is empty');
  const item = cart.items.find((i) => i.id === req.params.itemId);
  if (!item) throw errors.notFound('Cart item not found');

  const { quantity } = req.body;
  if (quantity === 0) {
    await prisma.cartItem.delete({ where: { id: item.id } });
    await recordInteraction(viewer.userId, viewer.sessionId, item.variant.productId, 'CART_REMOVE', 'cart');
  } else {
    if (quantity > item.variant.stock) throw errors.conflict(`Only ${item.variant.stock} left in stock`);
    await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  }
  const refreshed = await findActiveCart(viewer);
  return ok(res, mapCart(refreshed));
});

const removeItem = asyncHandler(async (req, res) => {
  const viewer = await resolveViewer(req);
  const cart = await findActiveCart(viewer);
  if (!cart) throw errors.notFound('Cart is empty');
  const item = cart.items.find((i) => i.id === req.params.itemId);
  if (!item) throw errors.notFound('Cart item not found');
  await prisma.cartItem.delete({ where: { id: item.id } });
  await recordInteraction(viewer.userId, viewer.sessionId, item.variant.productId, 'CART_REMOVE', 'cart');
  const refreshed = await findActiveCart(viewer);
  return ok(res, mapCart(refreshed));
});

const clear = asyncHandler(async (req, res) => {
  const viewer = await resolveViewer(req);
  const cart = await findActiveCart(viewer);
  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  }
  return ok(res, mapCart(null));
});

const router = Router();
router.get('/', list);
router.post('/items', validateBody(sharedCartItemSchema), addItem);
router.patch('/items/:itemId', validateBody(sharedCartUpdateSchema), updateItem);
router.delete('/items/:itemId', removeItem);
router.delete('/', clear);
router.delete('/all', clear);

export const cartRoutes = router;
export { mapCart, findActiveCart, getOrCreateCart, computeTotals };
