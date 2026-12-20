/**
 * Nova Atelier — database seed.
 * Creates a realistic, relationally-complete demo store:
 *  - 10 brands, 27 gendered categories, 8 styles
 *  - 62 products with variants (SKUs, per-variant stock), images
 *  - 12 users (1 admin + 11 persona customers with quiz preferences)
 *  - ~330 interactions forming real taste clusters for CF
 *  - 46 orders (snapshots, COD payments) driving verified reviews + FBT
 *  - 33 reviews (verified + unverified), wishlists
 *  - CF similarity + popularity precomputed via the REAL engine
 *
 * Run: node prisma/seed.js
 */
import fs from 'node:fs';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { INTERACTION_WEIGHTS } from '../packages/shared/constants.js';
import { rebuildAll } from '../apps/api/src/modules/recommendations/engine/rebuild.js';
import {
  brands, styles, categories, products, users, interactionPlan, orderPlan, reviewPlan, extraWishlist, blogPosts,
} from './seed-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? 'file:' + path.join(__dirname, '../db/custom.db') } } });

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);

async function clean() {
  // delete in FK-safe order
  await prisma.recommendationFeedback.deleteMany();
  await prisma.recommendationLog.deleteMany();
  await prisma.productSimilarity.deleteMany();
  await prisma.couponRedemption.deleteMany();
  await prisma.coupon.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.review.deleteMany();
  await prisma.wishlistItem.deleteMany();
  await prisma.wishlist.deleteMany();
  await prisma.interaction.deleteMany();
  await prisma.productImage.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.productStyle.deleteMany();
  await prisma.productCategory.deleteMany();
  await prisma.product.deleteMany();
  await prisma.userPreferenceCategory.deleteMany();
  await prisma.userPreferenceBrand.deleteMany();
  await prisma.userPreferenceStyle.deleteMany();
  await prisma.userPreference.deleteMany();
  await prisma.userSize.deleteMany();
  await prisma.address.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.blogPost.deleteMany();
  await prisma.category.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.style.deleteMany();
  await prisma.user.deleteMany();
}

async function seedCatalog() {
  const brandBySlug = new Map();
  for (const b of brands) {
    const created = await prisma.brand.create({
      data: { name: b.name, slug: b.slug, country: b.country, isFeatured: b.isFeatured, description: b.description, logoUrl: `/images/brands/${b.slug}.svg` },
    });
    brandBySlug.set(b.slug, created);
  }

  const categoryByKey = new Map(); // 'MEN:hoodies' -> row
  for (const c of categories) {
    const created = await prisma.category.create({
      data: {
        name: c.name, slug: c.slug, genderTarget: c.gender, description: c.description,
        sortOrder: c.sortOrder, imageUrl: `/images/categories/${c.gender.toLowerCase()}-${c.slug}.svg`,
      },
    });
    categoryByKey.set(`${c.gender}:${c.slug}`, created);
  }

  const styleByKey = new Map();
  for (const s of styles) {
    const created = await prisma.style.create({ data: { name: s.name, slug: s.key, description: s.description } });
    styleByKey.set(s.key, created);
  }

  const productBySlug = new Map();
  const variantByKey = new Map(); // 'slug|color|size' -> variant
  const brandCode = (slug) => slug.split('-').map((w) => w[0]).join('').toUpperCase().slice(0, 3);
  const skuColor = (c) => c.toUpperCase().slice(0, 3);

  // deliberate stock state: everything healthy, a few low, one fully OOS product
  const OOS_PRODUCTS = new Set(['satin-evening-gown']);
  const LOW_STOCK = new Map([
    ['longline-wool-coat|camel|M', 2],
    ['boxy-graphic-hoodie|olive|L', 1],
    ['runway-trainer|white|42', 3],
    ['bias-slip-dress|burgundy|S', 2],
  ]);

  for (const p of products) {
    const created = await prisma.product.create({
      data: {
        name: p.name,
        slug: p.slug,
        description: p.description,
        price: p.price,
        compareAtPrice: p.compareAtPrice ?? null,
        brandId: brandBySlug.get(p.brand).id,
        genderTarget: p.gender,
        material: p.material,
        season: p.season ?? 'ALL',
        occasion: p.occasion ?? 'EVERYDAY',
        isFeatured: Boolean(p.featured),
        publishedAt: daysAgo(p.daysAgo),
        productCategories: {
          create: p.cat.map((key) => ({ categoryId: categoryByKey.get(key).id })),
        },
        productStyles: {
          create: (p.styles ?? []).map((key) => ({ styleId: styleByKey.get(key).id })),
        },
        images: {
          create: [
            {
              url: fs.existsSync(path.join(__dirname, '../public/images/products', `${p.slug}.jpg`))
                ? `/images/products/${p.slug}.jpg`
                : `/images/products/${p.slug}.svg`,
              alt: `${p.name} by ${brandBySlug.get(p.brand).name}`,
              isPrimary: true,
              sortOrder: 0,
            },
            { url: `/images/products/${p.slug}-detail.svg`, alt: `${p.name} — fabric & detail`, color: p.colors[0], sortOrder: 1 },
          ],
        },
      },
    });
    productBySlug.set(p.slug, created);

    const variantRows = [];
    let first = true;
    for (const color of p.colors) {
      for (const size of p.sizes) {
        let stock = OOS_PRODUCTS.has(p.slug) ? 0 : 8 + ((p.slug.length * 7 + color.length * 3 + size.length * 5) % 25);
        const lowKey = `${p.slug}|${color}|${size}`;
        if (LOW_STOCK.has(lowKey)) stock = LOW_STOCK.get(lowKey);
        const sku = `${brandCode(p.slug)}-${p.slug.slice(0, 3).toUpperCase()}-${skuColor(color)}-${size}`.toUpperCase();
        const variant = await prisma.productVariant.create({
          data: { productId: created.id, sku, size: size === 'ONE_SIZE' ? null : size, color, stock, isDefault: first },
        });
        variantByKey.set(lowKey, variant);
        variantRows.push(variant);
        first = false;
      }
    }
  }

  return { brandBySlug, categoryByKey, styleByKey, productBySlug, variantByKey };
}

async function seedUsers() {
  const userByEmail = new Map();
  for (const u of users) {
    const created = await prisma.user.create({
      data: {
        email: u.email,
        name: u.name,
        passwordHash: await bcrypt.hash(u.password, 10),
        role: u.role,
        profile: u.profile ? { create: { firstName: u.profile.firstName, lastName: u.profile.lastName, phone: u.profile.phone, marketingOptIn: u.profile.marketingOptIn ?? false } } : undefined,
      },
    });
    if (u.address) {
      await prisma.address.create({
        data: {
          userId: created.id, label: u.address.label, fullName: u.name, phone: u.profile?.phone ?? '+20 100 555 0000',
          line1: u.address.line1, city: u.address.city, state: u.address.state ?? null,
          postalCode: u.address.postalCode, country: u.address.country, isDefault: true,
        },
      });
    }
    userByEmail.set(u.email, created);
  }
  return userByEmail;
}

async function seedPreferences(userByEmail, { styleByKey, categoryByKey, brandBySlug }) {
  for (const u of users) {
    if (!u.preferences) continue;
    const user = userByEmail.get(u.email);
    const pref = await prisma.userPreference.create({
      data: {
        userId: user.id,
        gender: u.preferences.gender ?? null,
        budgetMin: u.preferences.budgetMin ?? null,
        budgetMax: u.preferences.budgetMax ?? null,
        preferredColors: JSON.stringify(u.preferences.colors ?? []),
        preferredOccasions: JSON.stringify(u.preferences.occasions ?? []),
        preferredSeasons: JSON.stringify(u.preferences.seasons ?? []),
      },
    });
    if (u.preferences.styles?.length) {
      await prisma.userPreferenceStyle.createMany({
        data: u.preferences.styles.map((key) => ({ preferenceId: pref.id, styleId: styleByKey.get(key).id })),
      });
    }
    if (u.preferences.brands?.length) {
      await prisma.userPreferenceBrand.createMany({
        data: u.preferences.brands.map((slug) => ({ preferenceId: pref.id, brandId: brandBySlug.get(slug).id })),
      });
    }
    if (u.preferences.categories?.length) {
      const targetGenders = u.preferences.gender === 'MEN' || u.preferences.gender === 'WOMEN'
        ? [u.preferences.gender]
        : ['MEN', 'WOMEN'];
      const rows = [];
      for (const catSlug of u.preferences.categories) {
        for (const gender of targetGenders) {
          const cat = categoryByKey.get(`${gender}:${catSlug}`);
          if (cat) rows.push({ preferenceId: pref.id, categoryId: cat.id });
        }
      }
      if (rows.length) await prisma.userPreferenceCategory.createMany({ data: rows });
    }
    if (u.sizes?.length) {
      await prisma.userSize.createMany({ data: u.sizes.map((s) => ({ userId: user.id, type: s.type, value: s.value })) });
    }
  }
}

async function seedOrdersAndInteractions(userByEmail, { productBySlug, variantByKey }) {
  let orderSeq = 0;

  // ---- orders (snapshots + payments + PURCHASE interactions) ---------
  const userByName = new Map(users.map((u) => [u.email.split('@')[0], userByEmail.get(u.email)]));
  for (const [name, orders] of Object.entries(orderPlan)) {
    const user = userByName.get(name);
    for (const plan of orders) {
      orderSeq += 1;
      const placedAt = daysAgo(plan.daysAgo);
      const items = plan.items.map(([slug, color, size, qty]) => {
        const product = productBySlug.get(slug);
        const variant = variantByKey.get(`${slug}|${color}|${size}`);
        return { product, variant, qty, color, size };
      });
      const subtotal = items.reduce((sum, i) => sum + i.product.price * i.qty, 0);
      const shippingFee = subtotal >= 15000 ? 0 : 800;
      const total = subtotal + shippingFee;
      const address = await prisma.address.findFirst({ where: { userId: user.id } });
      const shipTo = address ?? { fullName: user.name, phone: '+20 100 555 0000', line1: '1 Default St', line2: null, city: 'Cairo', state: null, postalCode: '00000', country: 'EG' };

      const order = await prisma.order.create({
        data: {
          orderNumber: `NA-${placedAt.getFullYear()}${String(placedAt.getMonth() + 1).padStart(2, '0')}-${String(orderSeq).padStart(4, '0')}`,
          userId: user.id,
          status: plan.status,
          subtotal, shippingFee, total,
          contactEmail: user.email,
          contactPhone: shipTo.phone,
          shippingName: shipTo.fullName,
          shippingLine1: shipTo.line1, shippingLine2: shipTo.line2 ?? null,
          shippingCity: shipTo.city, shippingState: shipTo.state ?? null,
          shippingPostalCode: shipTo.postalCode, shippingCountry: shipTo.country,
          placedAt,
          cancelledAt: plan.status === 'CANCELLED' ? new Date(placedAt.getTime() + 86_400_000) : null,
          cancelReason: plan.cancelReason ?? null,
          items: {
            create: items.map((i) => ({
              productId: i.product.id,
              variantId: i.variant.id,
              productName: i.product.name,
              productSlug: i.product.slug,
              sku: i.variant.sku,
              size: i.size === 'ONE_SIZE' ? null : i.size,
              color: i.color,
              imageUrl: `/images/products/${i.product.slug}.jpg`,
              unitPrice: i.product.price,
              quantity: i.qty,
              lineTotal: i.product.price * i.qty,
            })),
          },
        },
      });

      const isPaid = ['DELIVERED'].includes(plan.status);
      await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'COD',
          status: isPaid ? 'PAID' : 'PENDING',
          amount: total,
          paidAt: isPaid ? new Date(placedAt.getTime() + 4 * 86_400_000) : null,
          transactionRef: isPaid ? `COD-${order.orderNumber}` : null,
        },
      });

      // decrement stock (realistic inventory trail), floor at 0
      for (const i of items) {
        await prisma.productVariant.update({
          where: { id: i.variant.id },
          data: { stock: { decrement: Math.min(i.qty, i.variant.stock) } },
        });
      }

      // PURCHASE interactions
      await prisma.interaction.createMany({
        data: items.map((i) => ({
          userId: user.id, productId: i.product.id, eventType: 'PURCHASE', createdAt: placedAt, source: 'order',
        })),
      });
    }
  }

  // ---- browsing interactions ----------------------------------------
  const interactionRows = [];
  for (const [name, events] of Object.entries(interactionPlan)) {
    const user = userByName.get(name);
    for (const [slug, eventType, ago, source] of events) {
      if (eventType === 'PURCHASE') continue; // recorded via orders above
      const product = productBySlug.get(slug);
      interactionRows.push({ userId: user.id, productId: product.id, eventType, createdAt: daysAgo(ago), source: source ?? 'seed' });
    }
  }
  await prisma.interaction.createMany({ data: interactionRows });

  // ---- wishlists -----------------------------------------------------
  const wishlistAdds = new Set();
  for (const [email, events] of Object.entries(interactionPlan)) {
    for (const [slug, eventType, ago] of events) {
      if (eventType === 'WISHLIST_ADD') wishlistAdds.add(`${email}|${slug}|${ago}`);
    }
  }
  for (const [email, slug, ago] of extraWishlist) wishlistAdds.add(`${email}|${slug}|${ago}`);

  for (const name of new Set([...wishlistAdds].map((k) => k.split('|')[0]))) {
    const user = userByName.get(name);
    await prisma.wishlist.create({ data: { userId: user.id } });
  }
  // create wishlist items against each user's wishlist (deduped per product)
  for (const name of new Set([...wishlistAdds].map((k) => k.split('|')[0]))) {
    const user = userByName.get(name);
    const wishlist = await prisma.wishlist.findUnique({ where: { userId: user.id } });
    const seenProducts = new Set();
    const rows = [];
    for (const key of wishlistAdds) {
      if (key.split('|')[0] !== name) continue;
      const [, slug, ago] = key.split('|');
      if (seenProducts.has(slug)) continue;
      seenProducts.add(slug);
      rows.push({ wishlistId: wishlist.id, productId: productBySlug.get(slug).id, createdAt: daysAgo(Number(ago)) });
    }
    await prisma.wishlistItem.createMany({ data: rows });
  }

  return { interactionCount: interactionRows.length, orderCount: orderSeq };
}

async function seedReviews(userByEmail, { productBySlug }) {
  // verified = user has a non-cancelled order containing the product
  const orders = await prisma.order.findMany({
    where: { status: { not: 'CANCELLED' } },
    include: { items: true },
  });
  const purchased = new Set();
  for (const o of orders) for (const item of o.items) purchased.add(`${o.userId}|${item.productId}`);

  const PENDING_REVIEWS = new Set(['lina|quilted-shoulder-bag', 'maya|silk-blouse']);
  const userByName = new Map(users.map((u) => [u.email.split('@')[0], userByEmail.get(u.email)]));
  let created = 0;
  for (const [name, slug, rating, title, body, ago] of reviewPlan) {
    const user = userByName.get(name);
    const product = productBySlug.get(slug);
    const isVerified = purchased.has(`${user.id}|${product.id}`);
    const status = PENDING_REVIEWS.has(`${name}|${slug}`) ? 'PENDING' : 'APPROVED';
    await prisma.review.create({
      data: { productId: product.id, userId: user.id, rating, title, body, isVerifiedPurchase: isVerified, status, createdAt: daysAgo(ago) },
    });
    created += 1;
  }

  // denormalise ratings (approved only)
  const approved = await prisma.review.groupBy({
    by: ['productId'],
    where: { status: 'APPROVED' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  for (const g of approved) {
    await prisma.product.update({
      where: { id: g.productId },
      data: { ratingAvg: Math.round((g._avg.rating ?? 0) * 100) / 100, ratingCount: g._count._all },
    });
  }
  return created;
}

async function seedRecommendationLogs() {
  // synthetic-but-honest demo analytics: impressions across slots with
  // click/purchase feedback so dashboards are non-empty out of the box.
  const products = await prisma.product.findMany({ where: { isActive: true }, select: { id: true } });
  const customers = await prisma.user.findMany({ where: { role: 'CUSTOMER' }, select: { id: true } });
  if (products.length === 0) return 0;
  const pick = (n) => products[Math.floor(Math.random() * products.length)].id;

  const logRows = [];
  const feedbackRows = [];
  let seq = 0;
  for (const user of customers) {
    for (const slot of ['for_you', 'similar', 'trending']) {
      for (let position = 0; position < 8; position += 1) {
        seq += 1;
        const id = `seedlog${String(seq).padStart(6, '0')}`;
        const productId = pick();
        const impressedAt = daysAgo(Math.random() * 25);
        logRows.push({ id, userId: user.id, slot, productId, position, score: 40 + Math.random() * 55, algorithm: 'seed-demo', impressedAt });
        if (Math.random() < 0.14) feedbackRows.push({ logId: id, userId: user.id, eventType: 'CLICK', createdAt: new Date(impressedAt.getTime() + 60_000) });
        if (Math.random() < 0.02) feedbackRows.push({ logId: id, userId: user.id, eventType: 'PURCHASE', createdAt: new Date(impressedAt.getTime() + 3_600_000) });
      }
    }
  }
  for (let i = 0; i < logRows.length; i += 500) await prisma.recommendationLog.createMany({ data: logRows.slice(i, i + 500) });
  if (feedbackRows.length) await prisma.recommendationFeedback.createMany({ data: feedbackRows });
  return logRows.length;
}

async function seedBlog() {
  for (const post of blogPosts) {
    await prisma.blogPost.create({
      data: {
        title: post.title, slug: post.slug, excerpt: post.excerpt, content: post.content,
        coverImage: `/images/blog/${post.slug}.svg`, tags: post.tags,
        readingMinutes: post.readingMinutes, publishedAt: daysAgo(post.daysAgo),
      },
    });
  }
  return blogPosts.length;
}

/** Promotional coupons — every pricing rule of the engine is demonstrated. */
async function seedCoupons() {
  const coupons = [
    {
      code: 'WELCOME10', description: '10% off your first order',
      type: 'PERCENT', value: 10, minSubtotal: 5000, maxDiscount: null,
      expiresAt: null, usageLimit: null,
    },
    {
      code: 'NOVA20', description: '$20 off orders over $120',
      type: 'FIXED', value: 2000, minSubtotal: 12000, maxDiscount: null,
      expiresAt: null, usageLimit: 100,
    },
    {
      code: 'STYLE15', description: '15% off, capped at $30 — winter campaign',
      type: 'PERCENT', value: 15, minSubtotal: 0, maxDiscount: 3000,
      expiresAt: daysAgo(-60), usageLimit: null,
    },
  ];
  for (const c of coupons) {
    await prisma.coupon.create({ data: { ...c, isActive: true } });
  }
  return coupons.length;
}

/**
 * Synthetic abandoned carts (clearly-labelled DEMO data): ACTIVE carts with
 * items whose last activity is 2-4 days old, so the admin abandoned-cart
 * report is non-empty on first run. Live traffic mixes in naturally.
 */
async function seedAbandonedCarts(userByEmail) {
  const plan = [
    { email: 'maya@novaatelier.test', slug: 'bias-slip-dress', qty: 1, idleDays: 2 },
    { email: 'omar@novaatelier.test', slug: 'boxy-graphic-hoodie', qty: 1, idleDays: 3 },
  ];
  const made = [];
  for (const item of plan) {
    const user = userByEmail.get(item.email);
    if (!user) continue;
    const variant = await prisma.productVariant.findFirst({
      where: { product: { slug: item.slug, isActive: true }, stock: { gt: 0 } },
      orderBy: [{ isDefault: 'desc' }, { color: 'asc' }],
    });
    if (!variant) continue;
    const cart = await prisma.cart.create({
      data: {
        userId: user.id,
        status: 'ACTIVE',
        createdAt: daysAgo(item.idleDays + 2),
        updatedAt: daysAgo(item.idleDays),
        items: { create: { variantId: variant.id, quantity: item.qty, addedAt: daysAgo(item.idleDays + 2) } },
      },
    });
    made.push(cart.id);
  }
  // one guest cart (cookie identity simulated with a stable session id)
  const guestVariant = await prisma.productVariant.findFirst({
    where: { product: { slug: 'everyday-runner', isActive: true }, stock: { gt: 0 } },
    orderBy: [{ isDefault: 'desc' }, { color: 'asc' }],
  });
  if (guestVariant) {
    const cart = await prisma.cart.create({
      data: {
        sessionId: 'seed-demo-guest-cart',
        status: 'ACTIVE',
        createdAt: daysAgo(3),
        updatedAt: daysAgo(2.5),
        items: { create: { variantId: guestVariant.id, quantity: 2, addedAt: daysAgo(3) } },
      },
    });
    made.push(cart.id);
  }
  return made.length;
}

async function main() {
  const t0 = Date.now();
  console.log('🌱 Seeding Nova Atelier…');
  await clean();
  const catalog = await seedCatalog();
  const userByEmail = await seedUsers();
  await seedPreferences(userByEmail, catalog);
  const { interactionCount, orderCount } = await seedOrdersAndInteractions(userByEmail, catalog);
  const reviewCount = await seedReviews(userByEmail, catalog);
  const logCount = await seedRecommendationLogs();
  const blogCount = await seedBlog();
  const couponCount = await seedCoupons();
  const abandonedCount = await seedAbandonedCarts(userByEmail);

  console.log('⚙️  Precomputing CF similarity + popularity (real engine)…');
  const rebuildStats = await rebuildAll({ lookbackDays: 180 });

  const counts = {
    users: await prisma.user.count(),
    brands: await prisma.brand.count(),
    categories: await prisma.category.count(),
    styles: await prisma.style.count(),
    products: await prisma.product.count(),
    variants: await prisma.productVariant.count(),
    interactions: await prisma.interaction.count(),
    orders: orderCount,
    reviews: reviewCount,
    wishlistItems: await prisma.wishlistItem.count(),
    recommendationLogs: logCount,
    blogPosts: blogCount,
    coupons: couponCount,
    demoAbandonedCarts: abandonedCount,
  };
  console.log('✅ Seed complete', { ...counts, ...rebuildStats, durationMs: Date.now() - t0 });

  console.log('\nDemo accounts (password shown for local development only):');
  console.log('  admin@novaatelier.test / Admin123!        (ADMIN)');
  console.log('  sofia@novaatelier.test / Demo123!         (streetwear+sporty persona)');
  console.log('  maya@novaatelier.test  / Demo123!         (feminine-luxury persona)');
  console.log('  omar@novaatelier.test  / Demo123!         (menswear streetwear persona)');
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
