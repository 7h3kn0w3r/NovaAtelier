/**
 * Recommendations data access — batch-oriented on purpose:
 * the whole interaction history is loaded in one query and scored
 * in memory (never per-product query loops).
 */
import { prisma } from '../../config/prisma.js';
import { cache } from '../../config/cache.js';
import { env } from '../../config/env.js';
import { INTERACTION_WEIGHTS } from '../../../../../packages/shared/constants.js';
import { buildCatalogIndex } from './engine/features.js';
import { engagementScores, popularityScores } from './engine/popularity.js';
import { buildInteractionMatrix, computeItemNeighbourhoods } from './engine/collaborative.js';

const CATALOG_TTL = 120;
const CF_TTL = Math.max(60, env.cfRebuildIntervalMin * 60);
const POPULARITY_TTL = 240;

/** Active products with the relations the engine needs (cached). */
export async function getCatalog() {
  return cache.wrap('recs:catalog', CATALOG_TTL, async () => {
    const [products, styles, brands, categories] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true },
        include: {
          brand: { select: { id: true, name: true, slug: true } },
          variants: { select: { id: true, size: true, color: true, stock: true, sku: true } },
          images: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
          productCategories: { select: { categoryId: true, category: { select: { id: true, name: true, slug: true, genderTarget: true } } } },
          productStyles: { select: { styleId: true, style: { select: { id: true, name: true, slug: true } } } },
        },
        orderBy: { publishedAt: 'desc' },
      }),
      prisma.style.findMany(),
      prisma.brand.findMany({ select: { id: true, name: true, slug: true } }),
      prisma.category.findMany({ select: { id: true, name: true, slug: true, genderTarget: true } }),
    ]);

    const catalogIndex = buildCatalogIndex(products);
    // per-product working data for ranking
    const data = new Map();
    for (const p of products) {
      const primaryCategory = p.productCategories[0]?.category ?? null;
      const inStock = p.variants.some((v) => v.stock > 0);
      data.set(p.id, {
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        compareAtPrice: p.compareAtPrice,
        genderTarget: p.genderTarget,
        material: p.material,
        season: p.season,
        occasion: p.occasion,
        ratingAvg: p.ratingAvg,
        ratingCount: p.ratingCount,
        popularityScore: p.popularityScore,
        publishedAt: p.publishedAt,
        brand: p.brand,
        primaryImage: p.images[0] ?? null,
        variants: p.variants,
        categories: p.productCategories.map((pc) => pc.category),
        styles: p.productStyles.map((ps) => ps.style),
        categoryId: primaryCategory?.id ?? null,
        inStock,
        isActive: true,
      });
    }
    return {
      products,
      data,
      index: catalogIndex,
      stylesById: new Map(styles.map((s) => [s.id, s])),
      brandsById: new Map(brands.map((b) => [b.id, b])),
      categoriesById: new Map(categories.map((c) => [c.id, c])),
    };
  });
}

/** One user's interaction history (plain rows; feature tags attached by the service from the cached catalog). */
export async function getUserInteractions(userId, { before } = {}) {
  const rows = await prisma.interaction.findMany({
    where: { userId, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 400,
  });
  return rows.map((r) => ({
    productId: r.productId,
    eventType: r.eventType,
    createdAt: r.createdAt,
  }));
}

/** Guest (cookie session) interactions — lighter, for anonymous recs. */
export async function getSessionInteractions(sessionId) {
  if (!sessionId) return [];
  const rows = await prisma.interaction.findMany({
    where: { sessionId, userId: null },
    orderBy: { createdAt: 'desc' },
    take: 120,
  });
  return rows.map((r) => ({
    productId: r.productId,
    eventType: r.eventType,
    createdAt: r.createdAt,
  }));
}

export async function getUserPreferences(userId) {
  const [pref, sizeRows] = await Promise.all([
    prisma.userPreference.findUnique({
      where: { userId },
      include: {
        styles: { include: { style: { select: { id: true, slug: true } } } },
        brands: { include: { brand: { select: { id: true, slug: true } } } },
        categories: { include: { category: { select: { id: true, slug: true } } } },
      },
    }),
    prisma.userSize.findMany({ where: { userId } }),
  ]);
  if (!pref) return null;
  return { ...pref, sizes: sizeRows };
}

/** Product ids the user already purchased (excluded from for-you). */
export async function getUserPurchaseIds(userId) {
  const orders = await prisma.order.findMany({
    where: { userId, status: { not: 'CANCELLED' } },
    select: { items: { select: { productId: true } } },
  });
  const ids = new Set();
  for (const o of orders) for (const item of o.items) if (item.productId) ids.add(item.productId);
  return ids;
}

/**
 * CF neighbourhood loaded from the persisted ProductSimilarity table.
 * Falls back to computing in-memory from raw interactions when the table
 * is empty (auto-heal after seedless boots).
 */
export async function getNeighbourhood() {
  return cache.wrap('recs:neighbourhood', CF_TTL, async () => {
    const rows = await prisma.productSimilarity.findMany({
      orderBy: [{ productIdA: 'asc' }, { similarity: 'desc' }],
    });
    if (rows.length > 0) {
      const map = new Map();
      for (const r of rows) {
        if (!map.has(r.productIdA)) map.set(r.productIdA, []);
        map.get(r.productIdA).push({ id: r.productIdB, similarity: r.similarity });
      }
      return { map, source: 'db', pairs: rows.length };
    }
    // cold path: compute from interactions directly
    const interactions = await loadWeightedInteractions(180);
    if (interactions.length === 0) return { map: new Map(), source: 'empty', pairs: 0 };
    const matrix = buildInteractionMatrix(interactions);
    const map = computeItemNeighbourhoods(matrix, env.cfTopN);
    return { map, source: 'computed', pairs: [...map.values()].reduce((a, l) => a + l.length, 0) };
  });
}

/** Popularity scores (time-decayed) for the whole catalogue (cached). */
export async function getPopularity() {
  return cache.wrap('recs:popularity', POPULARITY_TTL, async () => {
    const interactions = await loadWeightedInteractions(env.engagementLookbackDays);
    const { products } = await getCatalog();
    const engagement = engagementScores(interactions, env.popularityHalfLifeDays, env.engagementLookbackDays);
    const scores = popularityScores(
      products.map((p) => ({ id: p.id, ratingAvg: p.ratingAvg, ratingCount: p.ratingCount })),
      engagement,
    );
    return scores;
  });
}

async function loadWeightedInteractions(lookbackDays) {
  const cutoff = new Date(Date.now() - lookbackDays * 86_400_000);
  const rows = await prisma.interaction.findMany({
    where: { createdAt: { gte: cutoff }, userId: { not: null } },
    select: { userId: true, productId: true, eventType: true, createdAt: true },
  });
  return rows.map((r) => ({
    userId: r.userId,
    productId: r.productId,
    weight: INTERACTION_WEIGHTS[r.eventType] ?? 0,
    createdAt: r.createdAt,
  }));
}

/** All interactions for analytics / offline metric evaluation. */
export async function getAllWeightedInteractions(lookbackDays = 180) {
  return loadWeightedInteractions(lookbackDays);
}

/* ------------------------- logging & feedback ----------------------- */

export async function logRecommendations(rows) {
  if (!rows.length) return [];
  return prisma.recommendationLog.createMany({ data: rows }).then(() => rows);
}

export async function recordFeedback({ logId, userId, eventType }) {
  const log = await prisma.recommendationLog.findUnique({ where: { id: logId } });
  if (!log) return null;
  await prisma.recommendationFeedback.upsert({
    where: { logId_eventType: { logId, eventType } },
    create: { logId, userId: userId ?? log.userId, eventType },
    update: { userId: userId ?? log.userId },
  });
  return log;
}

export async function invalidateRecommendationCaches() {
  await cache.delPrefix('recs:');
}
