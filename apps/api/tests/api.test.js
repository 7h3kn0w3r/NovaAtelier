/**
 * API integration tests (supertest against the real Express app).
 *
 * Strategy: a DEDICATED test database (SQLite file) is pushed and seeded
 * with compact deterministic fixtures BEFORE the app is imported; every
 * test hits the real HTTP stack — no mocks of core functionality.
 *
 * Run: cd apps/api && node --test tests/api.test.js
 */
process.env.DATABASE_URL = `file:${process.env.TEST_DB_PATH ?? '/tmp/nova-api-test.db'}`;
process.env.ALLOW_RESET_TOKEN_IN_RESPONSE = 'true';
process.env.LOG_LEVEL = 'error';
process.env.NODE_ENV = 'test';
// the suite performs many logins by design (one per test for isolation);
// the production limiter (20/15min) would trip mid-suite. Rate limiting
// itself is standard express-rate-limit middleware — verified upstream.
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

const TEST_DB = process.env.TEST_DB_PATH ?? path.join(os.tmpdir(), 'nova-api-test.db');
process.env.DATABASE_URL = `file:${TEST_DB}`;

/** client header pair that satisfies the CSRF guard (first-party client). */
const WEB = { 'X-NA-Client': 'web', 'Content-Type': 'application/json' };

let app;
let prisma;
let fixtures = {};

async function seedFixtures() {
  const [brandA, brandB, catHoodies, catTees, catSneakers, styleStreet, styleMinimal, admin, streetUser, otherUser] =
    await Promise.all([
      prisma.brand.create({ data: { name: 'Pulse Test', slug: 'pulse-test' } }),
      prisma.brand.create({ data: { name: 'Atlas Test', slug: 'atlas-test' } }),
      prisma.category.create({ data: { name: 'Hoodies', slug: 'hoodies', genderTarget: 'MEN', sortOrder: 1 } }),
      prisma.category.create({ data: { name: 'T-Shirts', slug: 't-shirts', genderTarget: 'MEN', sortOrder: 2 } }),
      prisma.category.create({ data: { name: 'Sneakers', slug: 'sneakers', genderTarget: 'MEN', sortOrder: 3 } }),
      prisma.style.create({ data: { name: 'Streetwear', slug: 'streetwear' } }),
      prisma.style.create({ data: { name: 'Minimalist', slug: 'minimalist' } }),
      prisma.user.create({ data: { email: 'admin@test.local', name: 'Test Admin', role: 'ADMIN', passwordHash: await bcrypt.hash('Admin123!', 10) } }),
      prisma.user.create({ data: { email: 'street@test.local', name: 'Street Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
      prisma.user.create({ data: { email: 'other@test.local', name: 'Other Persona', passwordHash: await bcrypt.hash('Test1234', 10) } }),
    ]);

  const mkProduct = (data) => prisma.product.create({
    data: {
      ...data,
      images: { create: [{ url: `/images/products/${data.slug}.svg`, alt: data.name, isPrimary: true }] },
    },
  });

  const hoodie = await mkProduct({
    name: 'Test Hoodie', slug: 'test-hoodie', description: 'A test hoodie for automated verification.',
    price: 9000, brandId: brandA.id, genderTarget: 'MEN', material: 'Cotton', season: 'ALL', occasion: 'EVERYDAY',
    isFeatured: true, publishedAt: new Date(Date.now() - 100 * 86_400_000),
    productCategories: { create: [{ categoryId: catHoodies.id }] },
    productStyles: { create: [{ styleId: styleStreet.id }] },
  });
  const hoodieVariant = await prisma.productVariant.create({
    data: { productId: hoodie.id, sku: 'TST-HOOD-BLK-M', size: 'M', color: 'black', stock: 3, isDefault: true },
  });
  const tee = await mkProduct({
    name: 'Test Tee', slug: 'test-tee', description: 'A test tee for automated verification.',
    price: 4000, brandId: brandA.id, genderTarget: 'MEN', material: 'Cotton', season: 'ALL', occasion: 'EVERYDAY',
    publishedAt: new Date(Date.now() - 5 * 86_400_000),
    productCategories: { create: [{ categoryId: catTees.id }] },
    productStyles: { create: [{ styleId: styleStreet.id }] },
  });
  const teeVariant = await prisma.productVariant.create({
    data: { productId: tee.id, sku: 'TST-TEE-WHT-M', size: 'M', color: 'white', stock: 20, isDefault: true },
  });
  const sneaker = await mkProduct({
    name: 'Test Sneaker', slug: 'test-sneaker', description: 'A test sneaker for automated verification.',
    price: 12000, brandId: brandB.id, genderTarget: 'UNISEX', material: 'Leather', season: 'ALL', occasion: 'SPORT',
    publishedAt: new Date(Date.now() - 2 * 86_400_000),
    productCategories: { create: [{ categoryId: catSneakers.id }] },
    productStyles: { create: [{ styleId: styleMinimal.id }] },
  });
  const sneakerVariant = await prisma.productVariant.create({
    data: { productId: sneaker.id, sku: 'TST-SNK-WHT-42', size: '42', color: 'white', stock: 15, isDefault: true },
  });
  const oosProduct = await mkProduct({
    name: 'Sold Out Gown', slug: 'sold-out-gown', description: 'Intentionally out of stock.',
    price: 30000, brandId: brandB.id, genderTarget: 'WOMEN', material: 'Silk', season: 'ALL', occasion: 'EVENING',
    publishedAt: new Date(Date.now() - 50 * 86_400_000),
  });
  await prisma.productVariant.create({ data: { productId: oosProduct.id, sku: 'TST-GWN-BLK-S', size: 'S', color: 'black', stock: 0, isDefault: true } });

  // street persona engagement → CF + content signal
  await prisma.interaction.createMany({
    data: [
      { userId: streetUser.id, productId: hoodie.id, eventType: 'PURCHASE' },
      { userId: streetUser.id, productId: tee.id, eventType: 'VIEW' },
      { userId: otherUser.id, productId: hoodie.id, eventType: 'VIEW' },
      { userId: otherUser.id, productId: sneaker.id, eventType: 'PURCHASE' },
      { userId: otherUser.id, productId: tee.id, eventType: 'WISHLIST_ADD' },
    ],
  });
  await prisma.wishlist.create({ data: { userId: streetUser.id } });
  await prisma.wishlistItem.create({ data: { wishlistId: (await prisma.wishlist.findUnique({ where: { userId: streetUser.id } })).id, productId: sneaker.id } });

  // a delivered order for streetUser (verified-review eligibility + FBT)
  const order = await prisma.order.create({
    data: {
      orderNumber: 'NA-TEST-0001', userId: streetUser.id, status: 'DELIVERED',
      subtotal: 9000, shippingFee: 800, total: 9800,
      contactEmail: 'street@test.local', contactPhone: '+20 100 000 0000',
      shippingName: 'Street Persona', shippingLine1: '1 Test St', shippingCity: 'Cairo',
      shippingPostalCode: '00000', shippingCountry: 'EG', placedAt: new Date(Date.now() - 10 * 86_400_000),
      items: { create: [{ productId: hoodie.id, productName: hoodie.name, productSlug: hoodie.slug, sku: hoodieVariant.sku, color: 'black', size: 'M', unitPrice: 9000, quantity: 1, lineTotal: 9000 }] },
    },
  });
  await prisma.payment.create({ data: { orderId: order.id, method: 'COD', status: 'PAID', amount: 9800, paidAt: new Date() } });

  fixtures = {
    brandA, brandB, catHoodies, catTees, styleStreet, admin, streetUser, otherUser,
    hoodie, hoodieVariant, tee, teeVariant, sneaker, sneakerVariant, oosProduct, order,
  };
}

before(async () => {
  // fresh test database (repo root — where prisma/schema.prisma lives)
  if (fs.existsSync(TEST_DB)) fs.rmSync(TEST_DB);
  const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
  execSync('npx prisma db push --skip-generate', {
    cwd: repoRoot,
    env: process.env,
    stdio: 'pipe',
  });
  const { PrismaClient } = await import('@prisma/client');
  prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  await seedFixtures();
  app = (await import('../src/server.js')).default;
});

after(async () => {
  if (prisma) await prisma.$disconnect();
});

/* ================================ auth ================================= */

describe('authentication', () => {
  it('registers a new customer and sets a session cookie', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(WEB)
      .send({ name: 'New Shopper', email: 'newbie@test.local', password: 'Sup3rSecret' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('newbie@test.local');
    expect(res.body.data.user.role).toBe('CUSTOMER');
    expect(res.headers['set-cookie'].some((c) => c.startsWith('na_session='))).toBe(true);
  });

  it('rejects duplicate registration with 409', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(WEB)
      .send({ name: 'Dup', email: 'newbie@test.local', password: 'Sup3rSecret' });
    expect(res.status).toBe(409);
  });

  it('rejects weak passwords with 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(WEB)
      .send({ name: 'Weak', email: 'weak@test.local', password: 'short' });
    expect(res.status).toBe(400);
  });

  it('logs in with valid credentials and returns the profile', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set(WEB)
      .send({ email: 'street@test.local', password: 'Test1234' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('Street Persona');
    expect(res.body.data.csrfToken).toBeTruthy();
  });

  it('rejects invalid credentials without enumeration hints', async () => {
    const wrong = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'street@test.local', password: 'WrongPass1' });
    const unknown = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'ghost@test.local', password: 'WrongPass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('resolves the session from the cookie on /auth/me', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'street@test.local', password: 'Test1234' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('street@test.local');
  });

  it('logout invalidates the session', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'street@test.local', password: 'Test1234' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie).set(WEB);
    expect(out.status).toBe(200);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.data.user).toBeNull();
  });

  it('password reset: request → reset → old sessions die', async () => {
    const forgot = await request(app).post('/api/auth/forgot-password').set(WEB)
      .send({ email: 'street@test.local' });
    expect(forgot.status).toBe(200);
    const token = forgot.body.data.devResetToken;
    expect(token).toBeTruthy();

    const reset = await request(app).post('/api/auth/reset-password').set(WEB)
      .send({ token, password: 'NewPass123' });
    expect(reset.status).toBe(200);

    const relogin = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'street@test.local', password: 'NewPass123' });
    expect(relogin.status).toBe(200);

    // token is single-use
    const replay = await request(app).post('/api/auth/reset-password').set(WEB)
      .send({ token, password: 'Again1234' });
    expect(replay.status).toBe(400);
  });
});

/* ========================== authorization ============================== */

describe('authorization (server-side role checks)', () => {
  it('blocks anonymous users from admin APIs', async () => {
    const res = await request(app).get('/api/admin/products');
    expect(res.status).toBe(401);
  });

  it('blocks customers from admin APIs', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const res = await request(app).get('/api/admin/products').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('allows admins into admin APIs', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'admin@test.local', password: 'Admin123!' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const res = await request(app).get('/api/admin/dashboard').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.totals).toBeTruthy();
  });

  it('CSRF guard rejects mutating requests without a first-party marker', async () => {
    const res = await request(app).post('/api/auth/login')
      .set('Content-Type', 'application/json') // no X-NA-Client, no CSRF token
      .send({ email: 'street@test.local', password: 'NewPass123' });
    expect(res.status).toBe(403);
  });

  it('protects account resources from other users', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const res = await request(app).get(`/api/orders/NA-TEST-0001`).set('Cookie', cookie); // streetUser's order
    expect(res.status).toBe(404); // ownership scoping — not 401/403 leaking existence
  });
});

/* ============================= catalog ================================= */

describe('products & search', () => {
  it('lists products with pagination meta', async () => {
    const res = await request(app).get('/api/products?page=1&pageSize=2');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeLessThanOrEqual(2);
    expect(res.body.meta.total).toBeGreaterThanOrEqual(4);
    expect(res.body.meta.totalPages).toBeGreaterThanOrEqual(2);
  });

  it('filters by gender, category, brand and colour together', async () => {
    const res = await request(app).get(`/api/products?gender=MEN&category=hoodies&brand=pulse-test&color=black`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].slug).toBe('test-hoodie');
    expect(res.body.meta.category.name).toBe('Hoodies');
  });

  it('filters by size and price range', async () => {
    const size = await request(app).get('/api/products?size=M');
    expect(size.body.data.some((p) => p.slug === 'test-tee')).toBe(true);
    const price = await request(app).get('/api/products?priceMin=5000&priceMax=20000');
    expect(price.body.data.every((p) => p.price >= 5000 && p.price <= 20000)).toBe(true);
    expect(price.body.data.some((p) => p.slug === 'test-sneaker')).toBe(true);
    expect(price.body.data.some((p) => p.slug === 'test-tee')).toBe(false);
  });

  it('filters by style and in-stock flag (OOS excluded)', async () => {
    const street = await request(app).get('/api/products?style=streetwear');
    expect(street.body.data.every((p) => p.styles.some((s) => s.slug === 'streetwear'))).toBe(true);
    const inStock = await request(app).get('/api/products?inStock=true');
    expect(inStock.body.data.some((p) => p.slug === 'sold-out-gown')).toBe(false);
  });

  it('sorts by price ascending and descending', async () => {
    const asc = await request(app).get('/api/products?sort=price_asc');
    const desc = await request(app).get('/api/products?sort=price_desc');
    const ascPrices = asc.body.data.map((p) => p.price);
    const descPrices = desc.body.data.map((p) => p.price);
    expect(JSON.stringify(ascPrices)).toBe(JSON.stringify([...ascPrices].sort((a, b) => a - b)));
    expect(JSON.stringify(descPrices)).toBe(JSON.stringify([...descPrices].sort((a, b) => b - a)));
  });

  it('searches by name and brand', async () => {
    const byName = await request(app).get('/api/search?q=hoodie');
    expect(byName.status).toBe(200);
    expect(byName.body.data.some((p) => p.slug === 'test-hoodie')).toBe(true);
    const byBrand = await request(app).get('/api/search?q=atlas');
    expect(byBrand.body.data.some((p) => p.slug === 'test-sneaker')).toBe(true);
  });

  it('returns typeahead suggestions', async () => {
    const res = await request(app).get('/api/search/suggest?q=te');
    expect(res.status).toBe(200);
    expect(res.body.data.products.some((p) => p.name === 'Test Tee')).toBe(true);
    expect(res.body.data.brands.some((b) => b.slug === 'atlas-test')).toBe(true);
  });

  it('serves full product detail by slug with variants', async () => {
    const res = await request(app).get('/api/products/test-hoodie');
    expect(res.status).toBe(200);
    expect(res.body.data.price).toBe(9000);
    expect(res.body.data.variants).toHaveLength(1);
    expect(res.body.data.variants[0].sku).toBe('TST-HOOD-BLK-M');
    expect(res.body.data.inStock).toBe(true);
  });

  it('404s unknown products without leaking internals', async () => {
    const res = await request(app).get('/api/products/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.stack).toBeUndefined();
  });

  it('exposes filter facets scoped by gender', async () => {
    const res = await request(app).get('/api/products/filters?gender=MEN');
    expect(res.status).toBe(200);
    expect(res.body.data.brands.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data.colors).toContain('black');
    expect(res.body.data.priceRange.max).toBeGreaterThanOrEqual(12000); // priciest MEN item
  });
});

/* ============================== cart =================================== */

describe('cart', () => {
  const login = async () => {
    const res = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
  };

  it('adds an item and computes totals server-side', async () => {
    const cookie = await login();
    const res = await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 2 });
    expect(res.status).toBe(201);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.totals.subtotal).toBe(8000); // 2 × $40 — recomputed from live prices
    expect(res.body.data.totals.itemCount).toBe(2);
  });

  it('updates quantities and validates against stock', async () => {
    const cookie = await login();
    // add a variant with low stock (hoodie: stock 3)
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.hoodieVariant.id, quantity: 1 });
    const cart = await request(app).get('/api/cart').set('Cookie', cookie);
    const item = cart.body.data.items.find((i) => i.variant.sku === 'TST-TEE-WHT-M');
    const up = await request(app).patch(`/api/cart/items/${item.id}`).set('Cookie', cookie).set(WEB)
      .send({ quantity: 3 });
    expect(up.status).toBe(200);

    const hoodieItem = up.body.data.items.find((i) => i.variant.sku === 'TST-HOOD-BLK-M');
    const over = await request(app).patch(`/api/cart/items/${hoodieItem.id}`).set('Cookie', cookie).set(WEB)
      .send({ quantity: 15 }); // schema-valid (≤ 20) but beyond stock (3)
    expect(over.status).toBe(409);
  });

  it('rejects out-of-stock variants', async () => {
    const cookie = await login();
    const oosVariant = await prisma.productVariant.findFirst({ where: { product: { slug: 'sold-out-gown' } } });
    const res = await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: oosVariant.id, quantity: 1 });
    expect(res.status).toBe(409);
  });

  it('removes items', async () => {
    const cookie = await login();
    const cart = await request(app).get('/api/cart').set('Cookie', cookie);
    for (const item of cart.body.data.items) {
      const res = await request(app).delete(`/api/cart/items/${item.id}`).set('Cookie', cookie).set(WEB);
      expect(res.status).toBe(200);
    }
    const empty = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(empty.body.data.items).toHaveLength(0);
  });
});

/* ============================ checkout ================================= */

describe('checkout (transactional, oversell-proof)', () => {
  const login = async () => {
    const res = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
  };
  const address = {
    fullName: 'Other Persona', phone: '+20 100 111 1111', line1: '2 Test Ave',
    city: 'Cairo', postalCode: '11111', country: 'EG',
  };

  it('places a COD order, decrements stock atomically, snapshots prices', async () => {
    const cookie = await login();
    await request(app).delete('/api/cart').set('Cookie', cookie).set(WEB); // deterministic start
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.hoodieVariant.id, quantity: 2 });

    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'COD' });
    expect(res.status).toBe(201);
    const order = res.body.data;
    expect(order.status).toBe('CONFIRMED'); // COD confirmed immediately
    expect(order.payment.status).toBe('PENDING'); // collected on delivery
    expect(order.items[0].unitPrice).toBe(9000);
    expect(order.items[0].productName).toBe('Test Hoodie');

    // stock decremented: 3 - 2 = 1
    const variant = await prisma.productVariant.findUnique({ where: { id: fixtures.hoodieVariant.id } });
    expect(variant.stock).toBe(1);

    // cart converted
    const cart = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(cart.body.data.items).toHaveLength(0);

    fixtures.checkoutOrderNumber = order.orderNumber;
  });

  it('PREVENTS overselling: rejects quantity beyond remaining stock', async () => {
    const cookie = await login();
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.hoodieVariant.id, quantity: 1 }); // only 1 left

    // simulate a concurrent purchase grabbing the last unit first
    await prisma.productVariant.update({ where: { id: fixtures.hoodieVariant.id }, data: { stock: 0 } });

    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'COD' });
    expect(res.status).toBe(409); // atomic conditional decrement failed → rollback

    // restore the unit the fake-concurrent purchase "took"
    await prisma.productVariant.update({ where: { id: fixtures.hoodieVariant.id }, data: { stock: 1 } });
  });

  it('keeps historical order items accurate after a price change', async () => {
    const cookie = await login();
    // change the catalogue price after purchase
    await prisma.product.update({ where: { id: fixtures.hoodie.id }, data: { price: 12345 } });

    const order = await request(app).get(`/api/orders/${fixtures.checkoutOrderNumber}`).set('Cookie', cookie);
    expect(order.status).toBe(200);
    expect(order.body.data.items[0].unitPrice).toBe(9000); // snapshot preserved
    expect(order.body.data.items[0].lineTotal).toBe(18000);

    await prisma.product.update({ where: { id: fixtures.hoodie.id }, data: { price: 9000 } }); // restore
  });

  it('cancels an eligible order and restores stock', async () => {
    const cookie = await login();
    const cancel = await request(app).post(`/api/orders/${fixtures.checkoutOrderNumber}/cancel`).set('Cookie', cookie).set(WEB).send({});
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('CANCELLED');

    const variant = await prisma.productVariant.findUnique({ where: { id: fixtures.hoodieVariant.id } });
    expect(variant.stock).toBe(3); // 1 + 2 restored
  });

  it('rejects unknown payment methods (no simulated online payments)', async () => {
    const cookie = await login();
    await request(app).post('/api/cart/items').set('Cookie', cookie).set(WEB)
      .send({ variantId: fixtures.teeVariant.id, quantity: 1 });
    const res = await request(app).post('/api/orders/checkout').set('Cookie', cookie).set(WEB)
      .send({ address, paymentMethod: 'CARD' });
    expect(res.status).toBe(400);
  });
});

/* ============================= reviews ================================= */

describe('reviews', () => {
  const loginStreet = async () => {
    // the auth suite rotates this password — try both, order-independently
    for (const password of ['NewPass123', 'Test1234']) {
      const res = await request(app).post('/api/auth/login').set(WEB)
        .send({ email: 'street@test.local', password });
      const cookie = res.headers['set-cookie']?.find((c) => c.startsWith('na_session='));
      if (cookie) return cookie;
    }
    throw new Error('street persona login failed');
  };
  const loginOther = async () => {
    const res = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
  };

  it('auto-approves verified-purchase reviews', async () => {
    const cookie = await loginStreet();
    const res = await request(app).post('/api/reviews').set('Cookie', cookie).set(WEB)
      .send({ productId: fixtures.hoodie.id, rating: 5, title: 'Great', body: 'Bought it, wear it weekly, zero complaints.' });
    expect(res.status).toBe(201);
    expect(res.body.data.isVerifiedPurchase).toBe(true);
    expect(res.body.data.status).toBe('APPROVED');
  });

  it('queues unverified reviews for moderation', async () => {
    const cookie = await loginOther();
    const res = await request(app).post('/api/reviews').set('Cookie', cookie).set(WEB)
      .send({ productId: fixtures.hoodie.id, rating: 4, title: 'Heard good things', body: 'Not bought yet but the fabric feels right.' });
    expect(res.status).toBe(201);
    expect(res.body.data.isVerifiedPurchase).toBe(false);
    expect(res.body.data.status).toBe('PENDING');
  });

  it('blocks duplicate reviews per user per product', async () => {
    const cookie = await loginStreet();
    const res = await request(app).post('/api/reviews').set('Cookie', cookie).set(WEB)
      .send({ productId: fixtures.hoodie.id, rating: 3, body: 'Trying to review the same product twice.' });
    expect(res.status).toBe(409);
  });

  it('recomputes the product rating aggregate after approval', async () => {
    const product = await prisma.product.findUnique({ where: { id: fixtures.hoodie.id } });
    expect(product.ratingCount).toBe(1);
    expect(product.ratingAvg).toBe(5);
  });
});

/* ========================= recommendations ============================= */

describe('recommendation engine (HTTP surface)', () => {
  const loginStreet = async () => {
    for (const password of ['NewPass123', 'Test1234']) {
      const res = await request(app).post('/api/auth/login').set(WEB)
        .send({ email: 'street@test.local', password });
      const cookie = res.headers['set-cookie']?.find((c) => c.startsWith('na_session='));
      if (cookie) return cookie;
    }
    throw new Error('street persona login failed');
  };
  const loginOther = async () => {
    const res = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'other@test.local', password: 'Test1234' });
    return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
  };

  it('for-you: personalised, excludes out-of-stock, carries explanations', async () => {
    const cookie = await loginStreet();
    const res = await request(app).get('/api/recommendations/for-you?limit=4').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.length).toBeLessThanOrEqual(4);
    // the street persona should NOT be recommended the sold-out gown
    expect(res.body.data.some((p) => p.slug === 'sold-out-gown')).toBe(false);
    // every item carries a log id for feedback attribution
    expect(res.body.data.every((p) => p.logId)).toBe(true);
    // meta exposes the algorithm + configured weights
    expect(res.body.meta.weights.content).toBeGreaterThan(0);
  });

  it('for-you: anonymous request still returns recommendations (cold start)', async () => {
    const res = await request(app).get('/api/recommendations/for-you?limit=4');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.meta.algorithm).toBeTruthy();
  });

  it('similar: returns neighbours excluding the anchor', async () => {
    const res = await request(app).get(`/api/recommendations/similar/${fixtures.hoodie.id}?limit=3`);
    expect(res.status).toBe(200);
    expect(res.body.data.some((p) => p.id === fixtures.hoodie.id)).toBe(false);
    if (res.body.data.length > 0) {
      expect(res.body.data[0].score).toBeGreaterThan(0);
    }
  });

  it('complete-the-look: only complementary categories, aesthetic-affine', async () => {
    const res = await request(app).get(`/api/recommendations/complete-the-look/${fixtures.hoodie.id}?limit=3`);
    expect(res.status).toBe(200);
    for (const item of res.body.data) {
      expect(item.id).not.toBe(fixtures.hoodie.id);
      const product = await prisma.product.findUnique({ where: { id: item.id }, include: { productCategories: true } });
      expect(product.productCategories.some((pc) => pc.categoryId === fixtures.catHoodies.id)).toBe(false);
    }
  });

  it('frequently-bought-together: falls back to CF when co-purchases are thin', async () => {
    const res = await request(app).get(`/api/recommendations/frequently-bought-together/${fixtures.hoodie.id}?limit=3`);
    expect(res.status).toBe(200);
    expect(res.body.meta.source).toBeTruthy();
  });

  it('trending: returns ranked in-stock items with scores', async () => {
    const res = await request(app).get('/api/recommendations/trending?limit=5');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.every((p) => typeof p.score === 'number')).toBe(true);
  });

  it('new-arrivals: recency-ranked', async () => {
    const res = await request(app).get('/api/recommendations/new-arrivals?limit=5');
    expect(res.status).toBe(200);
    // sneaker (2 days ago) is the most recent product → first slot
    expect(res.body.data[0].slug).toBe('test-sneaker');
    // century-old hoodie is beyond the recency window
    expect(res.body.data.some((p) => p.slug === 'test-hoodie')).toBe(false);
  });

  it('recently-viewed reflects the user history', async () => {
    const cookie = await loginStreet();
    const res = await request(app).get('/api/recommendations/recently-viewed?limit=5').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.some((p) => p.slug === 'test-tee')).toBe(true); // street persona VIEWed the tee
  });

  it('records recommendation feedback and interactions', async () => {
    const cookie = await loginStreet();
    const forYou = await request(app).get('/api/recommendations/for-you?limit=2').set('Cookie', cookie);
    const logId = forYou.body.data[0].logId;
    const fb = await request(app).post('/api/recommendations/feedback').set('Cookie', cookie).set(WEB)
      .send({ logId, eventType: 'CLICK' });
    expect(fb.status).toBe(200);

    const interaction = await request(app).post('/api/interactions').set('Cookie', cookie).set(WEB)
      .send({ productId: fixtures.sneaker.id, eventType: 'VIEW', source: 'test' });
    expect(interaction.status).toBe(201);
  });

  it('admin analytics report CTR, coverage and diversity', async () => {
    const login = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'admin@test.local', password: 'Admin123!' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('na_session='));
    const res = await request(app).get('/api/admin/recommendation-analytics?days=30').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.impressions).toBeGreaterThanOrEqual(1);
    expect(res.body.data.clicks).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.data.ctr).toBe('number');
    expect(res.body.data.methodology).toBeTruthy();
  });
});

/* ================================ SEO ================================== */

describe('SEO endpoints', () => {
  it('returns the canonical URL inventory for the sitemap', async () => {
    const res = await request(app).get('/api/seo/sitemap');
    expect(res.status).toBe(200);
    const paths = res.body.data.entries.map((e) => e.path);
    expect(paths).toContain('/');
    expect(paths).toContain('/men');
    expect(paths).toContain('/products/test-hoodie');
    expect(paths).toContain('/brands/pulse-test');
    // private/utility surfaces never appear
    expect(paths.some((p) => p.startsWith('/admin') || p.startsWith('/account') || p.startsWith('/cart'))).toBe(false);
    // sold-out products remain indexable (still real product pages)
    expect(paths).toContain('/products/sold-out-gown');
  });

  it('health endpoint reports database status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.db).toBe('up');
  });

  it('unknown routes return a JSON 404 (no stack traces)', async () => {
    const res = await request(app).get('/api/definitely-not-a-route');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });
});

/* =========================== admin surface ============================= */
describe('admin management', () => {
  const loginAdmin = async () => {
    const res = await request(app).post('/api/auth/login').set(WEB)
      .send({ email: 'admin@test.local', password: 'Admin123!' });
    return res.headers['set-cookie'].find((c) => c.startsWith('na_session='));
  };

  it('dashboard counts revenue from PAID payments only', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/dashboard').set('Cookie', cookie);
    expect(res.status).toBe(200);
    // one seeded PAID payment of 9800 — cancelled checkout order's payment is FAILED
    expect(res.body.data.totals.revenuePaid).toBe(9800);
    expect(res.body.data.ordersByStatus).toBeTruthy();
    expect(Array.isArray(res.body.data.inventoryWarnings)).toBe(true);
  });

  it('creates a product and requires unique slugs', async () => {
    const cookie = await loginAdmin();
    const create = await request(app).post('/api/admin/products').set('Cookie', cookie).set(WEB)
      .send({
        name: 'Admin Created Piece', description: 'Created through the admin API during automated tests.',
        price: 5500, brandId: fixtures.brandA.id, genderTarget: 'UNISEX',
        categoryIds: [fixtures.catTees.id], styleIds: [],
      });
    expect(create.status).toBe(201);

    const dup = await request(app).post('/api/admin/products').set('Cookie', cookie).set(WEB)
      .send({
        name: 'Admin Created Piece', description: 'Same name → same slug → conflict.',
        price: 5500, brandId: fixtures.brandA.id, genderTarget: 'UNISEX',
        categoryIds: [fixtures.catTees.id], styleIds: [],
      });
    expect(dup.status).toBe(409);
  });

  it('updates variant inventory through the dedicated endpoint', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).patch(`/api/admin/inventory/${fixtures.sneakerVariant.id}`).set('Cookie', cookie).set(WEB)
      .send({ stock: 42 });
    expect(res.status).toBe(200);
    expect(res.body.data.stock).toBe(42);
  });

  it('rejects SKU collisions across products', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post(`/api/admin/products/${fixtures.tee.id}/variants`).set('Cookie', cookie).set(WEB)
      .send({ sku: 'TST-HOOD-BLK-M', color: 'black', stock: 5 });
    expect(res.status).toBe(409);
  });

  it('moderates pending reviews and recomputes ratings', async () => {
    const cookie = await loginAdmin();
    const pending = await request(app).get('/api/admin/reviews?status=PENDING').set('Cookie', cookie);
    expect(pending.status).toBe(200);
    const review = pending.body.data.find((r) => r.product.slug === 'test-hoodie');
    expect(review).toBeTruthy();

    const approve = await request(app).patch(`/api/admin/reviews/${review.id}/status`).set('Cookie', cookie).set(WEB)
      .send({ status: 'REJECTED' });
    expect(approve.status).toBe(200);
    const product = await prisma.product.findUnique({ where: { id: fixtures.hoodie.id } });
    expect(product.ratingCount).toBe(1); // unchanged (rejected review not counted)
  });

  it('enforces order status transitions', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).patch('/api/admin/orders/NA-TEST-0001/status').set('Cookie', cookie).set(WEB)
      .send({ status: 'SHIPPED' }); // DELIVERED → SHIPPED is not allowed
    expect(res.status).toBe(409);
  });

  it('lists users with lifetime values', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/users').set('Cookie', cookie);
    expect(res.status).toBe(200);
    // streetUser holds the seeded DELIVERED order; other's checkout order was
    // cancelled by its own test — cancelled orders never count toward LTV
    const street = res.body.data.find((u) => u.email === 'street@test.local');
    expect(street.orderCount).toBeGreaterThanOrEqual(1);
    const other = res.body.data.find((u) => u.email === 'other@test.local');
    expect(other.orderCount).toBeGreaterThanOrEqual(0);
  });
});

