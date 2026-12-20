/**
 * Admin module — management console APIs.
 * Every route requires ADMIN role (re-checked server-side on every call).
 * Revenue is ONLY counted from payments with status PAID (COD orders are
 * marked paid on delivery) per the configured payment workflow.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { requireAdmin } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { cache } from '../../config/cache.js';
import { logger } from '../../utils/logger.js';
import {
  adminProductSchema, adminVariantSchema, adminOrderStatusSchema,
  adminReviewStatusSchema, adminInventorySchema, adminUserSchema,
  adminCouponSchema, adminCouponCreateSchema,
} from '../../../../../packages/shared/validation.js';
import {
  ORDER_STATUSES, ORDER_CANCELLABLE, ABANDONED_CART_HOURS, CART_SWEEP_DAYS,
} from '../../../../../packages/shared/constants.js';
import { recomputeProductRating } from '../reviews/reviews.routes.js';
import * as recsService from '../recommendations/recommendations.service.js';

const router = Router();
router.use(requireAdmin);

/* ================================ dashboard ============================== */

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const revenueCutoff = new Date(Date.now() - 13 * 86_400_000);
  const abandonedCutoff = new Date(Date.now() - ABANDONED_CART_HOURS * 3_600_000);
  const [orderAgg, paidAgg, statusGroups, userCount, pendingReviews, lowStockVariants, recentOrders, recentPaidOrders, bestSellers, abandonedCarts] = await Promise.all([
    prisma.order.count({ where: { status: { not: 'CANCELLED' } } }),
    prisma.payment.aggregate({ where: { status: 'PAID' }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.user.count(),
    prisma.review.count({ where: { status: 'PENDING' } }),
    prisma.productVariant.findMany({
      where: { stock: { lte: 4 }, product: { isActive: true } },
      orderBy: { stock: 'asc' },
      take: 10,
      include: { product: { select: { id: true, name: true, slug: true } } },
    }),
    prisma.order.findMany({
      orderBy: { placedAt: 'desc' },
      take: 6,
      include: { user: { select: { name: true, email: true } }, payment: { select: { status: true } } },
    }),
    // revenue timeline (portable aggregation, no raw SQL — see DATABASE.md)
    prisma.order.findMany({
      where: { status: { not: 'CANCELLED' }, placedAt: { gte: revenueCutoff } },
      select: { placedAt: true, total: true },
    }),
    prisma.orderItem.groupBy({
      by: ['productId'],
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 8,
    }),
    // abandoned carts: ACTIVE carts with items, no activity for 24h+
    prisma.cart.findMany({
      where: { status: 'ACTIVE', updatedAt: { lt: abandonedCutoff }, items: { some: {} } },
      include: {
        items: { include: { variant: { include: { product: { select: { price: true } } } } } },
        user: { select: { email: true, name: true } },
      },
      orderBy: { updatedAt: 'asc' },
      take: 200,
    }),
  ]);

  const dayKey = (d) => d.toISOString().slice(0, 10);
  const byDay = new Map();
  for (let i = 13; i >= 0; i -= 1) {
    byDay.set(dayKey(new Date(Date.now() - i * 86_400_000)), { revenue: 0, orders: 0 });
  }
  for (const o of recentPaidOrders) {
    const key = dayKey(new Date(o.placedAt));
    if (byDay.has(key)) {
      byDay.get(key).revenue += o.total;
      byDay.get(key).orders += 1;
    }
  }
  const revenueByDay = [...byDay.entries()].map(([day, v]) => ({ day, revenue: v.revenue, orders: v.orders }));

  const bestSellerDetails = await prisma.product.findMany({
    where: { id: { in: bestSellers.map((b) => b.productId).filter(Boolean) } },
    select: { id: true, name: true, slug: true, images: { where: { isPrimary: true }, select: { url: true }, take: 1 }, brand: { select: { name: true } } },
  });
  const productById = new Map(bestSellerDetails.map((p) => [p.id, p]));

  // popular categories by units sold
  const soldItems = await prisma.orderItem.findMany({
    where: { order: { status: { not: 'CANCELLED' } } },
    select: { productId: true, quantity: true },
  });
  const productCats = await prisma.productCategory.findMany({
    select: { productId: true, categoryId: true, category: { select: { name: true } } },
  });
  const productCatsByProductId = new Map();
  for (const pc of productCats) {
    if (!productCatsByProductId.has(pc.productId)) productCatsByProductId.set(pc.productId, []);
    productCatsByProductId.get(pc.productId).push(pc.category.name);
  }
  const catSales = new Map();
  for (const item of soldItems) {
    const names = productCatsByProductId.get(item.productId);
    if (!names) continue;
    for (const name of names) {
      catSales.set(name, (catSales.get(name) ?? 0) + item.quantity);
    }
  }
  const popularCategories = [...catSales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([name, units]) => ({ name, units }));

  // recommendation engagement snapshot
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [impressions, clicks] = await Promise.all([
    prisma.recommendationLog.count({ where: { impressedAt: { gte: since30 } } }),
    prisma.recommendationFeedback.count({ where: { eventType: 'CLICK', createdAt: { gte: since30 } } }),
  ]);

  // abandoned-cart value = sum of line subtotals at CURRENT product prices
  const abandonedValue = abandonedCarts.reduce(
    (sum, c) => sum + c.items.reduce((s, i) => s + i.variant.product.price * i.quantity, 0),
    0,
  );
  const paidRevenue = paidAgg._sum.amount ?? 0;
  const paidCount = paidAgg._count._all;

  return ok(res, {
    totals: {
      orders: orderAgg,
      revenuePaid: paidRevenue,
      paidPayments: paidCount,
      // AOV = Total Revenue / Number of Completed (paid) Orders
      averageOrderValue: paidCount > 0 ? Math.round(paidRevenue / paidCount) : null,
      users: userCount,
      pendingReviews,
      recommendationImpressions30d: impressions,
      recommendationCtr30d: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 10000 : null,
      abandonedCarts24h: abandonedCarts.length,
      abandonedCartsValue24h: abandonedValue,
    },
    ordersByStatus: Object.fromEntries(ORDER_STATUSES.map((s) => [s, statusGroups.find((g) => g.status === s)?._count._all ?? 0])),
    revenueByDay: revenueByDay.map((r) => ({ day: r.day, revenue: Number(r.revenue ?? 0), orders: Number(r.orders ?? 0) })),
    bestSellers: bestSellers
      .filter((b) => productById.has(b.productId))
      .map((b) => ({
        product: {
          id: b.productId,
          name: productById.get(b.productId).name,
          slug: productById.get(b.productId).slug,
          image: productById.get(b.productId).images[0]?.url ?? null,
          brand: productById.get(b.productId).brand?.name ?? null,
        },
        unitsSold: b._sum.quantity,
        revenue: b._sum.lineTotal,
      })),
    popularCategories,
    inventoryWarnings: lowStockVariants.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      stock: v.stock,
      product: v.product,
    })),
    recentOrders: recentOrders.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      total: o.total,
      placedAt: o.placedAt,
      customer: o.user?.name ?? o.contactEmail,
      paymentStatus: o.payment?.status ?? null,
    })),
  });
}));

/* ================================= products =============================== */

router.get('/products', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.pageSize ?? '15', 10) || 15));
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = q ? { OR: [{ name: { contains: q } }, { slug: { contains: q } }] } : {};
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: {
        brand: { select: { name: true } },
        variants: { select: { stock: true } },
        productCategories: { select: { category: { select: { name: true } } } },
        productStyles: { select: { style: { select: { name: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return ok(res, products.map((p) => ({
    id: p.id, name: p.name, slug: p.slug, price: p.price, compareAtPrice: p.compareAtPrice,
    genderTarget: p.genderTarget, isActive: p.isActive, isFeatured: p.isFeatured,
    brand: p.brand.name,
    categories: p.productCategories.map((c) => c.category.name),
    styles: p.productStyles.map((s) => s.style.name),
    totalStock: p.variants.reduce((a, v) => a + v.stock, 0),
    ratingAvg: p.ratingCount > 0 ? p.ratingAvg : null,
    ratingCount: p.ratingCount,
    publishedAt: p.publishedAt, updatedAt: p.updatedAt,
  })), { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}));

const __adminDir = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_PRODUCTS_DIR = path.resolve(__adminDir, '../../../../../public/images/products');
function resolveProductImageUrls(slug) {
  const jpgExists = fs.existsSync(path.join(PUBLIC_PRODUCTS_DIR, `${slug}.jpg`));
  const svgExists = fs.existsSync(path.join(PUBLIC_PRODUCTS_DIR, `${slug}.svg`));
  const detailExists = fs.existsSync(path.join(PUBLIC_PRODUCTS_DIR, `${slug}-detail.svg`));
  const primary = jpgExists ? `/images/products/${slug}.jpg` : svgExists ? `/images/products/${slug}.svg` : '/images/hero.jpg';
  return detailExists
    ? [
        { url: primary, isPrimary: true, sortOrder: 0, suffix: '' },
        { url: `/images/products/${slug}-detail.svg`, isPrimary: false, sortOrder: 1, suffix: ' — detail' },
      ]
    : [{ url: primary, isPrimary: true, sortOrder: 0, suffix: '' }];
}

router.post('/products', validateBody(adminProductSchema), asyncHandler(async (req, res) => {
  const data = req.body;
  const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const clash = await prisma.product.findUnique({ where: { slug } });
  if (clash) throw errors.conflict('A product with a similar name (same slug) already exists');
  const imageDefs = resolveProductImageUrls(slug);
  const product = await prisma.product.create({
    data: {
      name: data.name,
      slug,
      description: data.description,
      price: data.price,
      compareAtPrice: data.compareAtPrice ?? null,
      brandId: data.brandId,
      genderTarget: data.genderTarget,
      material: data.material ?? null,
      season: data.season ?? 'ALL',
      occasion: data.occasion ?? 'EVERYDAY',
      isFeatured: data.isFeatured ?? false,
      isActive: data.isActive ?? true,
      productCategories: { create: data.categoryIds.map((categoryId) => ({ categoryId })) },
      productStyles: { create: (data.styleIds ?? []).map((styleId) => ({ styleId })) },
      images: {
        create: imageDefs.map((img) => ({
          url: img.url,
          alt: `${data.name}${img.suffix}`,
          isPrimary: img.isPrimary,
          sortOrder: img.sortOrder,
        })),
      },
    },
  });
  await cache.delPrefix('recs:');
  await cache.delPrefix('filters:');
  return ok(res, { id: product.id, slug: product.slug }, undefined, 201);
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: {
      brand: { select: { id: true, name: true } },
      variants: true,
      images: true,
      productCategories: { select: { categoryId: true, category: { select: { name: true, genderTarget: true } } } },
      productStyles: { select: { styleId: true, style: { select: { name: true } } } },
    },
  });
  if (!product) throw errors.notFound('Product not found');
  return ok(res, {
    id: product.id, name: product.name, slug: product.slug, description: product.description,
    price: product.price, compareAtPrice: product.compareAtPrice,
    brandId: product.brandId, brand: product.brand, genderTarget: product.genderTarget,
    material: product.material, season: product.season, occasion: product.occasion,
    isActive: product.isActive, isFeatured: product.isFeatured,
    categoryIds: product.productCategories.map((c) => c.categoryId),
    categories: product.productCategories.map((c) => c.category),
    styleIds: product.productStyles.map((s) => s.styleId),
    styles: product.productStyles.map((s) => s.style),
    variants: product.variants,
    images: product.images,
    ratingAvg: product.ratingCount > 0 ? product.ratingAvg : null,
    ratingCount: product.ratingCount,
  });
}));

router.patch('/products/:id', validateBody(adminProductSchema.partial()), asyncHandler(async (req, res) => {
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) throw errors.notFound('Product not found');
  const data = req.body;
  await prisma.product.update({
    where: { id: existing.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.price !== undefined ? { price: data.price } : {}),
      ...(data.compareAtPrice !== undefined ? { compareAtPrice: data.compareAtPrice } : {}),
      ...(data.brandId !== undefined ? { brandId: data.brandId } : {}),
      ...(data.genderTarget !== undefined ? { genderTarget: data.genderTarget } : {}),
      ...(data.material !== undefined ? { material: data.material } : {}),
      ...(data.season !== undefined ? { season: data.season } : {}),
      ...(data.occasion !== undefined ? { occasion: data.occasion } : {}),
      ...(data.isFeatured !== undefined ? { isFeatured: data.isFeatured } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });
  if (data.categoryIds) {
    await prisma.productCategory.deleteMany({ where: { productId: existing.id } });
    await prisma.productCategory.createMany({ data: data.categoryIds.map((categoryId) => ({ productId: existing.id, categoryId })) });
  }
  if (data.styleIds) {
    await prisma.productStyle.deleteMany({ where: { productId: existing.id } });
    await prisma.productStyle.createMany({ data: data.styleIds.map((styleId) => ({ productId: existing.id, styleId })) });
  }
  await cache.delPrefix('recs:');
  await cache.delPrefix('filters:');
  return ok(res, { updated: true });
}));

router.delete('/products/:id', asyncHandler(async (req, res) => {
  const existing = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { orderItems: true } } },
  });
  if (!existing) throw errors.notFound('Product not found');
  if (existing._count.orderItems > 0) {
    // historical orders reference this product — soft delete keeps them intact
    await prisma.product.update({ where: { id: existing.id }, data: { isActive: false } });
    await cache.delPrefix('recs:');
    return ok(res, { deleted: false, deactivated: true, reason: 'Product has order history — deactivated instead of deleted' });
  }
  await prisma.product.delete({ where: { id: existing.id } });
  await cache.delPrefix('recs:');
  await cache.delPrefix('filters:');
  return ok(res, { deleted: true });
}));

/* ------------------------------- variants ------------------------------- */

router.post('/products/:id/variants', validateBody(adminVariantSchema), asyncHandler(async (req, res) => {
  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) throw errors.notFound('Product not found');
  const skuClash = await prisma.productVariant.findUnique({ where: { sku: req.body.sku } });
  if (skuClash) throw errors.conflict('SKU already exists');
  const variant = await prisma.productVariant.create({
    data: { productId: product.id, ...req.body },
  });
  await cache.delPrefix('recs:');
  return ok(res, variant, undefined, 201);
}));

router.patch('/variants/:variantId', validateBody(adminVariantSchema.partial()), asyncHandler(async (req, res) => {
  const variant = await prisma.productVariant.findUnique({ where: { id: req.params.variantId } });
  if (!variant) throw errors.notFound('Variant not found');
  const updated = await prisma.productVariant.update({ where: { id: variant.id }, data: req.body });
  await cache.delPrefix('recs:');
  return ok(res, updated);
}));

router.patch('/inventory/:variantId', validateBody(adminInventorySchema), asyncHandler(async (req, res) => {
  const variant = await prisma.productVariant.findUnique({ where: { id: req.params.variantId } });
  if (!variant) throw errors.notFound('Variant not found');
  const updated = await prisma.productVariant.update({
    where: { id: variant.id },
    data: { stock: req.body.stock },
  });
  return ok(res, { variantId: updated.id, sku: updated.sku, stock: updated.stock });
}));

/* ================================== orders ================================ */

router.get('/orders', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.pageSize ?? '15', 10) || 15));
  const status = ORDER_STATUSES.includes(req.query.status) ? req.query.status : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ orderNumber: { contains: q } }, { contactEmail: { contains: q } }, { user: { name: { contains: q } } }] } : {}),
  };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        user: { select: { name: true, email: true } },
        payment: { select: { status: true, method: true } },
        items: { select: { productName: true, quantity: true } },
      },
    }),
  ]);
  return ok(res, orders.map((o) => ({
    orderNumber: o.orderNumber, status: o.status, total: o.total, currency: o.currency,
    placedAt: o.placedAt, customer: o.user?.name ?? o.contactEmail, email: o.contactEmail,
    paymentStatus: o.payment?.status ?? null, paymentMethod: o.payment?.method ?? null,
    itemCount: o.items.reduce((a, i) => a + i.quantity, 0),
  })), { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}));

router.get('/orders/:orderNumber', asyncHandler(async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { orderNumber: req.params.orderNumber },
    include: { items: true, payment: true, user: { select: { name: true, email: true } } },
  });
  if (!order) throw errors.notFound('Order not found');
  return ok(res, {
    orderNumber: order.orderNumber, status: order.status, total: order.total, subtotal: order.subtotal,
    shippingFee: order.shippingFee, placedAt: order.placedAt, cancelledAt: order.cancelledAt,
    cancelReason: order.cancelReason, customer: order.user?.name ?? order.contactEmail,
    contactEmail: order.contactEmail, contactPhone: order.contactPhone,
    shipping: {
      name: order.shippingName, line1: order.shippingLine1, line2: order.shippingLine2,
      city: order.shippingCity, state: order.shippingState, postalCode: order.shippingPostalCode,
      country: order.shippingCountry,
    },
    payment: order.payment,
    items: order.items,
  });
}));

const ALLOWED_TRANSITIONS = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

router.patch('/orders/:orderNumber/status', validateBody(adminOrderStatusSchema), asyncHandler(async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { orderNumber: req.params.orderNumber },
    include: { items: true, payment: true },
  });
  if (!order) throw errors.notFound('Order not found');
  const next = req.body.status;
  const allowed = ALLOWED_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(next)) {
    throw errors.conflict(`Cannot move order from ${order.status} to ${next}. Allowed: ${allowed.join(', ') || 'none'}`);
  }

  await prisma.$transaction(async (tx) => {
    if (next === 'CANCELLED') {
      for (const item of order.items) {
        if (item.variantId) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } },
          }).catch(() => {});
        }
      }
      if (order.payment?.status === 'PENDING') {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: 'FAILED', failureReason: 'Order cancelled before payment collection' },
        });
      }
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: next, ...(next === 'CANCELLED' ? { cancelledAt: new Date() } : {}) },
    });
    // COD: delivered => payment collected
    if (next === 'DELIVERED' && order.payment && order.payment.method === 'COD' && order.payment.status === 'PENDING') {
      await tx.payment.update({
        where: { id: order.payment.id },
        data: { status: 'PAID', paidAt: new Date(), transactionRef: `COD-${order.orderNumber}` },
      });
    }
  });

  logger.info('Order status updated', { orderNumber: order.orderNumber, from: order.status, to: next });
  return ok(res, { orderNumber: order.orderNumber, status: next });
}));

/* ================================== reviews =============================== */

router.get('/reviews', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(50, Number.parseInt(req.query.pageSize ?? '15', 10) || 15);
  const status = ['PENDING', 'APPROVED', 'REJECTED'].includes(req.query.status) ? req.query.status : undefined;
  const where = status ? { status } : {};
  const [total, reviews] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        product: { select: { name: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return ok(res, reviews.map((r) => ({
    id: r.id, rating: r.rating, title: r.title, body: r.body, status: r.status,
    isVerifiedPurchase: r.isVerifiedPurchase, createdAt: r.createdAt,
    author: r.user?.name ?? 'Unknown', authorEmail: r.user?.email,
    product: r.product,
  })), { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}));

router.patch('/reviews/:id/status', validateBody(adminReviewStatusSchema), asyncHandler(async (req, res) => {
  const review = await prisma.review.findUnique({ where: { id: req.params.id } });
  if (!review) throw errors.notFound('Review not found');
  await prisma.review.update({ where: { id: review.id }, data: { status: req.body.status } });
  await recomputeProductRating(review.productId);
  return ok(res, { id: review.id, status: req.body.status });
}));

/* =================================== users ================================ */

router.get('/users', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(50, Number.parseInt(req.query.pageSize ?? '20', 10) || 20);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : {};
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true, name: true, email: true, role: true, isActive: true, createdAt: true,
        orders: { select: { total: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return ok(res, users.map((u) => {
    const valid = u.orders.filter((o) => o.status !== 'CANCELLED');
    return {
      id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive, createdAt: u.createdAt,
      orderCount: valid.length,
      lifetimeValue: valid.reduce((a, o) => a + o.total, 0),
    };
  }), { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}));

router.patch('/users/:id', validateBody(adminUserSchema), asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw errors.notFound('User not found');
  if (user.id === req.user.id && req.body.role === 'CUSTOMER') {
    throw errors.badRequest('You cannot demote your own admin account');
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(req.body.role ? { role: req.body.role } : {}),
      ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
    },
  });
  if (req.body.isActive === false) {
    await prisma.session.deleteMany({ where: { userId: user.id } });
  }
  return ok(res, { id: user.id, updated: true });
}));

/* ================================= coupons ================================ */

function mapCoupon(coupon, redemptionAgg = null) {
  return {
    id: coupon.id,
    code: coupon.code,
    description: coupon.description ?? null,
    type: coupon.type,
    value: coupon.value,
    minSubtotal: coupon.minSubtotal,
    maxDiscount: coupon.maxDiscount ?? null,
    expiresAt: coupon.expiresAt ?? null,
    usageLimit: coupon.usageLimit ?? null,
    usedCount: coupon.usedCount,
    isActive: coupon.isActive,
    createdAt: coupon.createdAt,
    ...(redemptionAgg
      ? { ordersRedeemed: redemptionAgg._count._all, totalDiscounted: redemptionAgg._sum.amount ?? 0 }
      : {}),
  };
}

router.get('/coupons', asyncHandler(async (_req, res) => {
  const coupons = await prisma.coupon.findMany({
    orderBy: { createdAt: 'desc' },
    include: { redemptions: { select: { amount: true } } },
  });
  return ok(res, coupons.map((c) => mapCoupon(c, {
    _count: { _all: c.redemptions.length },
    _sum: { amount: c.redemptions.reduce((a, r) => a + r.amount, 0) },
  })));
}));

router.post('/coupons', validateBody(adminCouponCreateSchema), asyncHandler(async (req, res) => {
  const data = req.body;
  const clash = await prisma.coupon.findUnique({ where: { code: data.code } });
  if (clash) throw errors.conflict(`Coupon code ${data.code} already exists`);
  const coupon = await prisma.coupon.create({
    data: {
      code: data.code,
      description: data.description ?? null,
      type: data.type,
      value: data.value,
      minSubtotal: data.minSubtotal ?? 0,
      maxDiscount: data.maxDiscount ?? null,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      usageLimit: data.usageLimit ?? null,
      isActive: data.isActive ?? true,
    },
  });
  logger.info('Coupon created', { code: coupon.code });
  return ok(res, mapCoupon(coupon), undefined, 201);
}));

router.patch('/coupons/:id', validateBody(adminCouponSchema.partial()), asyncHandler(async (req, res) => {
  const existing = await prisma.coupon.findUnique({ where: { id: req.params.id } });
  if (!existing) throw errors.notFound('Coupon not found');
  const d = req.body;
  await prisma.coupon.update({
    where: { id: existing.id },
    data: {
      ...(d.description !== undefined ? { description: d.description } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.value !== undefined ? { value: d.value } : {}),
      ...(d.minSubtotal !== undefined ? { minSubtotal: d.minSubtotal } : {}),
      ...(d.maxDiscount !== undefined ? { maxDiscount: d.maxDiscount } : {}),
      ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt ? new Date(d.expiresAt) : null } : {}),
      ...(d.usageLimit !== undefined ? { usageLimit: d.usageLimit } : {}),
      ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
    },
  });
  const fresh = await prisma.coupon.findUnique({ where: { id: existing.id } });
  return ok(res, mapCoupon(fresh));
}));

router.delete('/coupons/:id', asyncHandler(async (req, res) => {
  const existing = await prisma.coupon.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { redemptions: true } } },
  });
  if (!existing) throw errors.notFound('Coupon not found');
  if (existing._count.redemptions > 0) {
    // historical redemptions reference this coupon — deactivate, never delete
    await prisma.coupon.update({ where: { id: existing.id }, data: { isActive: false } });
    return ok(res, { deleted: false, deactivated: true, reason: 'Coupon has redemptions — deactivated instead of deleted' });
  }
  await prisma.coupon.delete({ where: { id: existing.id } });
  return ok(res, { deleted: true });
}));

/* ============================ abandoned carts ============================= */

/**
 * Abandoned-cart tracking (digital-marketing surface).
 * Definition: a cart that still has items, is ACTIVE, and has had no
 * activity for >= ?hours (default 24). No unsolicited email is ever sent —
 * the recovery flow is a report the merchant acts on manually.
 */
router.get('/abandoned-carts', asyncHandler(async (req, res) => {
  const hours = Math.min(168, Math.max(1, Number.parseInt(req.query.hours ?? String(ABANDONED_CART_HOURS), 10) || ABANDONED_CART_HOURS));
  const cutoff = new Date(Date.now() - hours * 3_600_000);
  const carts = await prisma.cart.findMany({
    where: { status: 'ACTIVE', updatedAt: { lt: cutoff }, items: { some: {} } },
    include: {
      items: { include: { variant: { include: { product: { select: { name: true, slug: true, price: true } } } } } },
      user: { select: { email: true, name: true } },
    },
    orderBy: { updatedAt: 'asc' },
    take: 100,
  });
  const rows = carts.map((c) => {
    const subtotal = c.items.reduce((s, i) => s + i.variant.product.price * i.quantity, 0);
    const topItem = [...c.items].sort((a, b) => b.quantity - a.quantity)[0];
    return {
      cartId: c.id,
      customer: c.user ? { name: c.user.name, email: c.user.email } : { name: 'Guest', email: null },
      itemCount: c.items.reduce((s, i) => s + i.quantity, 0),
      subtotal,
      topProduct: topItem ? topItem.variant.product.name : null,
      lastActivity: c.updatedAt,
      idleHours: Math.round((Date.now() - c.updatedAt.getTime()) / 3_600_000),
    };
  });
  return ok(res, rows, {
    hours,
    totalCarts: rows.length,
    totalValue: rows.reduce((s, r) => s + r.subtotal, 0),
    // recovery rate of realistic reminder emails is ~10% (industry benchmark
    // for cart-recovery campaigns) — shown as an estimate, never a measurement
    estimatedRecoverableAt10Pct: Math.round(rows.reduce((s, r) => s + r.subtotal, 0) * 0.1),
  });
}));

/** Sweep: label carts inactive >= CART_SWEEP_DAYS as ABANDONED (reversible). */
router.post('/abandoned-carts/sweep', asyncHandler(async (_req, res) => {
  const cutoff = new Date(Date.now() - CART_SWEEP_DAYS * 86_400_000);
  const result = await prisma.cart.updateMany({
    where: { status: 'ACTIVE', updatedAt: { lt: cutoff }, items: { some: {} } },
    data: { status: 'ABANDONED' },
  });
  return ok(res, { swept: result.count, cutoff });
}));

/* ========================= business intelligence ========================= */

/**
 * Rank-based quintile score (1..5): higher value => higher score.
 * Ties share their group's HIGHEST rank, so equal values always receive
 * equal scores and the top group always reaches 5.
 */
function quintileScores(values) {
  const n = values.length;
  if (n === 0) return new Map();
  if (n === 1) return new Map([[values[0], 3]]); // single data point → neutral
  return new Map(values.map((v) => {
    let less = 0;
    let equal = 0;
    for (const other of values) {
      if (other < v) less += 1;
      else if (other === v) equal += 1;
    }
    const rank = less + equal; // last ascending position of the tie group
    return [v, 1 + Math.floor((4 * (rank - 1)) / (n - 1))];
  }));
}

/**
 * RFM customer segmentation computed from REAL order data.
 *  Recency   — days since the customer's last non-cancelled order
 *  Frequency — number of non-cancelled orders
 *  Monetary  — total spend of those orders (cents)
 * Scores are rank-based quintiles; segments follow the standard RFM map.
 */
router.get('/analytics/business', asyncHandler(async (_req, res) => {
  const customers = await prisma.user.findMany({
    where: { role: 'CUSTOMER', isActive: true },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  const orders = await prisma.order.findMany({
    where: { status: { not: 'CANCELLED' } },
    select: { userId: true, total: true, placedAt: true },
  });

  const stats = new Map();
  for (const { id } of customers) stats.set(id, { userId: id, orders: 0, spend: 0, lastOrder: null });
  for (const o of orders) {
    const s = stats.get(o.userId);
    if (!s) continue;
    s.orders += 1;
    s.spend += o.total;
    if (!s.lastOrder || o.placedAt > s.lastOrder) s.lastOrder = o.placedAt;
  }
  const buyers = [...stats.values()].filter((s) => s.orders > 0);
  for (const s of buyers) s.recencyDays = Math.floor((Date.now() - s.lastOrder.getTime()) / 86_400_000);

  // quintile scores: recency (lower days = better), frequency, monetary
  const rScores = quintileScores(buyers.map((s) => -s.recencyDays));
  const fScores = quintileScores(buyers.map((s) => s.orders));
  const mScores = quintileScores(buyers.map((s) => s.spend));
  for (const s of buyers) {
    s.r = rScores.get(-s.recencyDays);
    s.f = fScores.get(s.orders);
    s.m = mScores.get(s.spend);
    // standard RFM segment map (highest-value rules first)
    if (s.r >= 4 && s.f >= 4) s.segment = 'Champions';
    else if (s.f >= 4) s.segment = 'Loyal';
    else if (s.r >= 4 && s.f >= 2) s.segment = 'Potential loyalists';
    else if (s.r >= 4 && s.f === 1) s.segment = 'New customers';
    else if (s.r <= 2 && s.f >= 3) s.segment = 'At risk';
    else if (s.r <= 2 && s.f <= 2) s.segment = 'Hibernating';
    else s.segment = 'Needs attention';
  }

  const nameById = new Map(customers.map((c) => [c.id, c]));
  const segments = [...buyers.reduce((acc, s) => {
    if (!acc.has(s.segment)) acc.set(s.segment, { segment: s.segment, customers: 0, totalSpend: 0, orders: 0 });
    const g = acc.get(s.segment);
    g.customers += 1;
    g.totalSpend += s.spend;
    g.orders += s.orders;
    return acc;
  }, new Map()).values()].sort((a, b) => b.totalSpend - a.totalSpend);

  const paidAgg = await prisma.payment.aggregate({ where: { status: 'PAID' }, _sum: { amount: true }, _count: { _all: true } });
  const paidRevenue = paidAgg._sum.amount ?? 0;
  const paidCount = paidAgg._count._all;
  const orderValues = orders.map((o) => o.total);

  return ok(res, {
    aov: {
      // AOV = Total Revenue / Number of Completed (paid) orders
      value: paidCount > 0 ? Math.round(paidRevenue / paidCount) : null,
      revenuePaid: paidRevenue,
      paidOrders: paidCount,
      formula: 'Average Order Value = Total Paid Revenue / Number of Paid Orders',
    },
    orderStats: {
      count: orders.length,
      averageValue: orders.length ? Math.round(orderValues.reduce((a, b) => a + b, 0) / orders.length) : null,
      medianValue: orderValues.length
        ? orderValues.slice().sort((a, b) => a - b)[Math.floor(orderValues.length / 2)]
        : null,
    },
    rfm: {
      method: 'rank-based quintiles over real non-cancelled orders',
      segments,
      customers: buyers.map((s) => ({
        name: nameById.get(s.userId)?.name,
        email: nameById.get(s.userId)?.email,
        recencyDays: s.recencyDays,
        orders: s.orders,
        spend: s.spend,
        scores: { r: s.r, f: s.f, m: s.m },
        segment: s.segment,
      })).sort((a, b) => b.spend - a.spend),
    },
  });
}));

/* ========================= recommendation intelligence ==================== */

router.get('/recommendation-analytics', asyncHandler(async (req, res) => {
  const days = Math.min(90, Math.max(7, Number.parseInt(req.query.days ?? '30', 10) || 30));
  const [analytics, precision] = await Promise.all([
    recsService.getAnalytics({ days }),
    req.query.evaluate === 'true'
      ? recsService.evaluatePrecisionRecall({ days, k: 8 })
      : Promise.resolve(null),
  ]);
  return ok(res, { ...analytics, ...(precision ? { offlinePrecisionRecall: precision } : {}) });
}));

router.post('/recommendations/rebuild', asyncHandler(async (_req, res) => {
  const stats = await recsService.rebuild();
  return ok(res, stats);
}));

export const adminRoutes = router;
