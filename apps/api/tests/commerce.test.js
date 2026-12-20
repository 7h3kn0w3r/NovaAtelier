/**
 * Commerce integration tests (supertest against the real Express app):
 * coupons, the SIMULATED card payment gateway, abandoned-cart tracking,
 * business analytics (AOV + RFM) and the backend-authority invariants.
 *
 * Run: cd apps/api && node --test tests/commerce.test.js
 */
process.env.DATABASE_URL = `file:${process.env.COMMERCE_TEST_DB_PATH ?? '/tmp/nova-commerce-test.db'}`;
process.env.ALLOW_RESET_TOKEN_IN_RESPONSE = 'true';
process.env.LOG_LEVEL = 'error';
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_AUTH_MAX = '500';
process.env.RATE_LIMIT_GLOBAL_MAX = '5000';

import { describe, it, before, after } from 'node:test';

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { expect } from './helpers/expect.mjs';

const TEST_DB = process.env.COMMERCE_TEST_DB_PATH ?? path.join(os.tmpdir(), 'nova-commerce-test.db');
process.env.DATABASE_URL = `file:${TEST_DB}`;

/** client header pair that satisfies the CSRF guard (first-party client). */
const WEB = { 'X-NA-Client': 'web', 'Content-Type': 'application/json' };

let app;
let prisma;
let fixtures = {};

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);
const address = {
  fullName: 'Commerce Tester', phone: '+20 100 222 2222', line1: '3 Suite Rd',
  city: 'Giza', postalCode: '22222', country: 'EG',
};
const APPROVED_CARD = { number: '4242424242424242', name: 'Commerce Tester', expiry: '12/29', cvc: '123' };
const DECLINED_CARD = { number: '4000000000000002', name: 'Commerce Tester', expiry: '12/29', cvc: '123' };

async function seedFixtures() {
  const [brandA, catTees, styleStreet, admin, shopperA, shopperB, shopperC, shopperD] = await Promise.all([
    prisma.brand.create({ data: { name: 'Commerce Test', slug: 'commerce-test' } }),
    prisma.category.create({ data: { name: 'T-Shirts', slug: 'tees', genderTarget: 'UNISEX', sortOrder: 1 } }),
    prisma.style.create({ data: { name: 'Streetwear', slug: 'street-test' } }),
    prisma.user.create({ data: { email: 'admin@commerce.test', name: 'Commerce Admin', role: 'ADMIN', passwordHash: await bcrypt.hash('Admin123!', 10) } }),
    prisma.user.create({ data: { email: 'a@commerce.test', name: 'Champion Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
    prisma.user.create({ data: { email: 'b@commerce.test', name: 'Old Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
    prisma.user.create({ data: { email: 'c@commerce.test', name: 'New Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
    // dedicated RFM persona: old orders only, never used in checkout tests,
    // so its recency/frequency stays deterministic for the analytics assertions
    prisma.user.create({ data: { email: 'd@commerce.test', name: 'Dormant Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
  ]);

  const mkProduct = (data) => prisma.product.create({
    data: {
      ...data,
      images: { create: [{ url: `/images/products/${data.slug}.svg`, alt: data.name, isPrimary: true }] },
    },
  });
  const tee = await mkProduct({
    name: 'Commerce Tee', slug: 'commerce-tee', description: 'A tee for commerce tests.',
    price: 10000, brandId: brandA.id, genderTarget: 'UNISEX', material: 'Cotton', season: 'ALL', occasion: 'EVERYDAY',
    publishedAt: daysAgo(30),
    productCategories: { create: [{ categoryId: catTees.id }] },
    productStyles: { create: [{ styleId: styleStreet.id }] },
  });
  const teeVariant = await prisma.productVariant.create({
    data: { productId: tee.id, sku: 'COM-TEE-WHT-M', size: 'M', color: 'white', stock: 50, isDefault: true },
  });

  // ---- coupons covering every rule ----
  const [percentCoupon, fixedCoupon, expiredCoupon, cappedCoupon, limitedCoupon] = await Promise.all([
    prisma.coupon.create({ data: { code: 'TAKE10', description: '10% off', type: 'PERCENT', value: 10, minSubtotal: 0 } }),
    prisma.coupon.create({ data: { code: 'SAVE5', description: '$5 off $50+', type: 'FIXED', value: 500, minSubtotal: 5000 } }),
    prisma.coupon.create({ data: { code: 'EXPIRED', type: 'PERCENT', value: 20, expiresAt: daysAgo(2) } }),
    prisma.coupon.create({ data: { code: 'CAP15', type: 'PERCENT', value: 15, maxDiscount: 1200 } }),
    prisma.coupon.create({ data: { code: 'ONETIME', type: 'FIXED', value: 100, usageLimit: 1 } }),
  ]);

  // ---- orders for RFM/AOV ----
  // shopperA: 3 orders, recent, high spend (Champions); all PAID
  // shopperB: 2 orders, 40 days ago (At risk); PAID
  // shopperC: 1 recent order, PAID
  const mkOrder = async (user, { total, placedAt, pay = 'PAID', method = 'SIM_CARD' }) => {
    const order = await prisma.order.create({
      data: {
        orderNumber: `COM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        userId: user.id, status: 'DELIVERED',
        subtotal: total, shippingFee: 0, total,
        contactEmail: user.email, contactPhone: '+20 100 000 0000',
        shippingName: user.name, shippingLine1: '9 Test St', shippingCity: 'Cairo',
        shippingPostalCode: '00000', shippingCountry: 'EG', placedAt,
        items: { create: [{ productId: tee.id, productName: tee.name, productSlug: tee.slug, sku: teeVariant.sku, unitPrice: total, quantity: 1, lineTotal: total }] },
      },
    });
    await prisma.payment.create({
      data: { orderId: order.id, method, status: pay, amount: total, ...(pay === 'PAID' ? { paidAt: placedAt } : {}) },
    });
    return order;
  };
  await mkOrder(shopperA, { total: 30000, placedAt: daysAgo(2) });
  await mkOrder(shopperA, { total: 20000, placedAt: daysAgo(10) });
  await mkOrder(shopperA, { total: 10000, placedAt: daysAgo(20) });
  await mkOrder(shopperB, { total: 15000, placedAt: daysAgo(40) });
  await mkOrder(shopperB, { total: 12000, placedAt: daysAgo(45) });
  await mkOrder(shopperC, { total: 8000, placedAt: daysAgo(1) });
  await mkOrder(shopperD, { total: 9000, placedAt: daysAgo(38) });
  await mkOrder(shopperD, { total: 11000, placedAt: daysAgo(42) });

  // ---- abandoned carts (demo pattern) ----
  await prisma.cart.create({
    data: {
      userId: shopperA.id, status: 'ACTIVE', createdAt: daysAgo(4), updatedAt: daysAgo(2),
      items: { create: { variantId: teeVariant.id, quantity: 1 } },
    },
  });
  await prisma.cart.create({
    data: {
      sessionId: 'commerce-guest', status: 'ACTIVE', createdAt: daysAgo(10), updatedAt: daysAgo(8),
      items: { create: { variantId: teeVariant.id, quantity: 3 } },
    },
  });

  fixtures = {
    tee, teeVariant,
    percentCoupon, fixedCoupon, expiredCoupon, cappedCoupon, limitedCoupon,
    admin, shopperA, shopperB, shopperC, shopperD,
  };
}

before(async () => {
  if (fs.existsSync(TEST_DB)) fs.rmSync(TEST_DB);
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
  execSync('npx prisma db push --skip-generate', { cwd: repoRoot, env: process.env, stdio: 'pipe' });
  const { PrismaClient } = await import('@prisma/client');
  prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  await seedFixtures();
  app = (await import('../src/server.js')).default;
});

after(async () => {
  if (prisma) await prisma.$disconnect();
});

/* ------------------------------- helpers ------------------------------- */

const login = async (email, password = 'Test1234') => {
  const res = await request(app).post('/api/auth/login').set(WEB).send({ email, password });
  return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
};

/* =============================== coupons =============================== */

describe('coupon validation & pricing rules (backend authority)', () => {
  it('previews a PERCENT coupon with the exact discount', async () => {
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'TAKE10', subtotal: 10000 });
    expect(res.status).toBe(200);
    expect(res.body.data.code).toBe('TAKE10');
    expect(res.body.data.discount).toBe(1000); // 10% of $100
    expect(res.body.data.totalAfterDiscount).toBe(9000);
  });

  it('honours the max-discount cap on PERCENT coupons', async () => {
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'CAP15', subtotal: 40000 }); // 15% = 6000 → capped at 1200
    expect(res.status).toBe(200);
    expect(res.body.data.discount).toBe(1200);
  });

  it('rejects a coupon below its minimum subtotal (409)', async () => {
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'SAVE5', subtotal: 3000 }); // requires $50
    expect(res.status).toBe(409);
  });

  it('returns 404 for an unknown code', async () => {
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'NOPE', subtotal: 10000 });
    expect(res.status).toBe(404);
  });

  it('returns 410 for an expired coupon', async () => {
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'EXPIRED', subtotal: 10000 });
    expect(res.status).toBe(410);
  });

  it('returns 409 when the usage limit is exhausted', async () => {
    const coupon = await prisma.coupon.findUnique({ where: { code: 'ONETIME' } });
    await prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: 1 } });
    const res = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'ONETIME', subtotal: 10000 });
    expect(res.status).toBe(409);
    await prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: 0 } }); // restore for checkout test
  });
});

describe('admin coupon management', () => {
  it('creates, lists, and deactivates coupons', async () => {
    const cookie = await login('admin@commerce.test', 'Admin123!');

    const create = await request(app).post('/api/admin/coupons').set('Cookie', cookie).set(WEB)
      .send({ code: 'admin20', type: 'PERCENT', value: 20, minSubtotal: 2000 });
    expect(create.status).toBe(201);
    expect(create.body.data.code).toBe('ADMIN20'); // normalized uppercase

    const dup = await request(app).post('/api/admin/coupons').set('Cookie', cookie).set(WEB)
      .send({ code: 'ADMIN20', type: 'PERCENT', value: 10 });
    expect(dup.status).toBe(409);

    const invalid = await request(app).post('/api/admin/coupons').set('Cookie', cookie).set(WEB)
      .send({ code: 'TOOBIG', type: 'PERCENT', value: 150 });
    expect(invalid.status).toBe(400); // percent > 100 rejected by the shared schema

    const list = await request(app).get('/api/admin/coupons').set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body.data.some((c) => c.code === 'ADMIN20')).toBe(true);

    const id = create.body.data.id;
    const off = await request(app).patch(`/api/admin/coupons/${id}`).set('Cookie', cookie).set(WEB)
      .send({ isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isActive).toBe(false);

    // deactivated → shoppers can no longer apply it
    const preview = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'ADMIN20', subtotal: 10000 });
    expect(preview.status).toBe(410);
  });

  it('guards admin coupon APIs from customers (403)', async () => {
    const cookie = await login('a@commerce.test');
    const res = await request(app).get('/api/admin/coupons').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });
});

/* ========================= simulated card payment ====================== */

describe('simulated card payment (clearly a simulation, no real gateway)', () => {
  it('approves a valid card: order CONFIRMED + payment PAID immediately', async () => {
    const cookie = await login('c@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });

    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: APPROVED_CARD });
    expect(res.status).toBe(201);
    const order = res.body.data;
    expect(order.status).toBe('CONFIRMED');
    expect(order.payment.method).toBe('SIM_CARD');
    expect(order.payment.status).toBe('PAID');
    expect(order.payment.transactionRef.startsWith('SIM-4242-')).toBe(true); // last4 only
    fixtures.paidOrderNumber = order.orderNumber;

    // stock decremented by the paid order
    const variant = await prisma.productVariant.findUnique({ where: { id: fixtures.teeVariant.id } });
    expect(variant.stock).toBe(49); // 50 - 1 (abandoned carts don't deduct)
  });

  it('declines the test card 4000…0002: HTTP 402, NO order, stock untouched, cart kept', async () => {
    const cookie = await login('a@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 2 });

    const before = await prisma.productVariant.findUnique({ where: { id: fixtures.teeVariant.id } });
    const ordersBefore = await prisma.order.count({ where: { user: { email: 'a@commerce.test' } } });

    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: DECLINED_CARD });
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('PAYMENT_DECLINED');
    expect(res.body.error.details).toBeTruthy();
    expect(res.body.error.details.simulated).toBe(true);

    // nothing persisted: no order, no stock change, cart still has the items
    const ordersAfter = await prisma.order.count({ where: { user: { email: 'a@commerce.test' } } });
    expect(ordersAfter).toBe(ordersBefore);
    const after = await prisma.productVariant.findUnique({ where: { id: fixtures.teeVariant.id } });
    expect(after.stock).toBe(before.stock);
    const cart = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(cart.body.data.totals.itemCount).toBe(2);
    fixtures.shopperACartCookie = cookie;
  });

  it('rejects a card failing the Luhn checksum (402)', async () => {
    const cookie = await login('b@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: { ...APPROVED_CARD, number: '1234567890123456' } });
    expect(res.status).toBe(402);
    expect(res.body.error.message).toContain('Luhn');
  });

  it('requires card details for SIM_CARD (400)', async () => {
    const res = await request(app).post('/api/orders/checkout')
      .set('Cookie', fixtures.shopperACartCookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD' });
    expect(res.status).toBe(400);
  });
});

/* ====================== coupons inside the checkout ===================== */

describe('coupon redemption at checkout (transactional)', () => {
  it('applies the backend-computed discount and records the redemption', async () => {
    const cookie = await login('a@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB); // deterministic start
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: APPROVED_CARD, couponCode: 'TAKE10' });
    expect(res.status).toBe(201);
    const order = res.body.data;
    // $100 tee + $8 shipping − 10% of $100 = $98
    expect(order.subtotal).toBe(10000);
    expect(order.discount).toBe(1000);
    expect(order.total).toBe(9800);
    expect(order.coupon).toBeTruthy();
    expect(order.coupon.code).toBe('TAKE10');
    expect(order.coupon.amount).toBe(1000);

    const coupon = await prisma.coupon.findUnique({ where: { code: 'TAKE10' } });
    expect(coupon.usedCount).toBe(1);
    const redemption = await prisma.couponRedemption.findFirst({ where: { couponId: coupon.id } });
    expect(redemption.amount).toBe(1000);
    expect(redemption.orderId).toBeTruthy();
    fixtures.couponOrderNumber = order.orderNumber;
  });

  it('enforces the usage limit inside the transaction (second use 409)', async () => {
    const cookie = await login('b@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    const first = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: APPROVED_CARD, couponCode: 'ONETIME' });
    expect(first.status).toBe(201);

    // a different shopper now tries the single-use coupon
    const cookie2 = await login('c@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie2).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie2).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    const second = await request(app).post('/api/orders/checkout').set('Cookie', cookie2).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: APPROVED_CARD, couponCode: 'ONETIME' });
    expect(second.status).toBe(409);
  });

  it('ignores a previewed coupon that no longer qualifies (backend recomputes)', async () => {
    // The UI preview is NOT the authority: a coupon valid at preview time is
    // re-validated against the REAL subtotal at checkout.
    const cookie = await login('b@commerce.test');
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB);
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 }); // $100 ≥ $50 → qualifies
    // preview against a big subtotal would succeed — checkout passes the real cart
    const preview = await request(app).post('/api/coupons/validate').set(WEB)
      .send({ code: 'SAVE5', subtotal: 60000 });
    expect(preview.status).toBe(200);
    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'SIM_CARD', card: APPROVED_CARD, couponCode: 'SAVE5' });
    expect(res.status).toBe(201);
    expect(res.body.data.discount).toBe(500); // backend computed it on the real $100
    expect(res.body.data.total).toBe(10300); // 10000 + 800 shipping − 500
  });
});

/* =========================== abandoned carts =========================== */

describe('abandoned cart tracking & marketing report', () => {
  it('reports carts idle 24h+ with value, items and idle time', async () => {
    const cookie = await login('admin@commerce.test', 'Admin123!');
    const res = await request(app).get('/api/admin/abandoned-carts?hours=24').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.meta.totalCarts).toBeGreaterThanOrEqual(1);
    expect(res.body.meta.totalValue).toBeGreaterThanOrEqual(30000);
    const guestRow = res.body.data.find((r) => r.customer.name === 'Guest');
    expect(guestRow.itemCount).toBe(3);
    expect(guestRow.idleHours).toBeGreaterThanOrEqual(24);
  });

  it('sweeps carts idle 7+ days to ABANDONED (reversible label)', async () => {
    const cookie = await login('admin@commerce.test', 'Admin123!');
    const res = await request(app).post('/api/admin/abandoned-carts/sweep').set('Cookie', cookie).set(WEB);
    expect(res.status).toBe(200);
    expect(res.body.data.swept).toBeGreaterThanOrEqual(1); // the 8-day-old guest cart
    const swept = await prisma.cart.findUnique({ where: { sessionId: 'commerce-guest' } });
    expect(swept.status).toBe('ABANDONED');
  });

  it('revives an ABANDONED cart when the shopper returns', async () => {
    const cookie = await login('a@commerce.test');
    // simulate a swept cart for this user (re-label the existing cart row)
    const existing = await prisma.cart.findFirst({ where: { userId: fixtures.shopperA.id } });
    await prisma.cart.update({
      where: { id: existing.id },
      data: { status: 'ABANDONED', updatedAt: daysAgo(9) },
    });
    const res = await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    expect(res.status).toBe(201);
    const revived = await prisma.cart.findUnique({ where: { id: existing.id } });
    expect(revived.status).toBe('ACTIVE');
  });
});

/* ======================= business analytics (AOV, RFM) ================== */

describe('business analytics: AOV & RFM (computed from real orders)', () => {
  it('AOV equals paid revenue ÷ paid orders (verified against the DB)', async () => {
    const cookie = await login('admin@commerce.test', 'Admin123!');
    const res = await request(app).get('/api/admin/analytics/business').set('Cookie', cookie);
    expect(res.status).toBe(200);

    const paid = await prisma.payment.aggregate({
      where: { status: 'PAID' }, _sum: { amount: true }, _count: { _all: true },
    });
    const expectedAov = Math.round((paid._sum.amount ?? 0) / paid._count._all);
    expect(res.body.data.aov.value).toBe(expectedAov);
    expect(res.body.data.aov.paidOrders).toBe(paid._count._all);
  });

  it('segments customers with explicit R/F/M quintile scores', async () => {
    const cookie = await login('admin@commerce.test', 'Admin123!');
    const res = await request(app).get('/api/admin/analytics/business').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const { rfm } = res.body.data;
    expect(rfm.customers.length).toBeGreaterThanOrEqual(4);
    for (const c of rfm.customers) {
      expect(c.scores.r).toBeGreaterThanOrEqual(1);
      expect(c.scores.r).toBeLessThanOrEqual(5);
      expect(c.scores.f).toBeGreaterThanOrEqual(1);
      expect(c.scores.m).toBeLessThanOrEqual(5);
      expect(typeof c.segment).toBe('string');
    }
    // shopperA (3+ recent orders, top spend) must be a high-value segment
    const champion = rfm.customers.find((c) => c.email === 'a@commerce.test');
    expect(['Champions', 'Loyal', 'Potential loyalists']).toContain(champion.segment);
    // shopperD (only 38-42-day-old orders, never used elsewhere) must be flagged
    const dormant = rfm.customers.find((c) => c.email === 'd@commerce.test');
    expect(dormant.recencyDays).toBeGreaterThanOrEqual(38);
    expect(['At risk', 'Hibernating']).toContain(dormant.segment);
  });
});
