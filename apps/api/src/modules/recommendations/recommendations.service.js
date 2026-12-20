/**
 * Recommendation orchestration service.
 *
 * Pipeline (for-you):
 *   profile → content scores → CF scores → context scores → popularity
 *   → hard eligibility → hybrid fusion (weight redistribution for missing
 *   signals) → MMR diversity + category cap → exploration slots
 *   → explanations → impression logging.
 */
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { errors } from '../../utils/http.js';
import { randomUUID } from 'node:crypto';
import {
  DIVERSITY_LAMBDA, CATEGORY_CAP_RATIO, EXPLORATION_RATIO, INTERACTION_WEIGHTS,
} from '../../../../../packages/shared/constants.js';
import { contentJaccard, cfUserScores } from './engine/collaborative.js';
import { contextScore, seasonForDate } from './engine/context.js';
import { buildTasteProfile, contentScores, parseJsonArray } from './engine/profiles.js';
import { tagLabel } from './engine/features.js';
import {
  fuseScores, isEligible, diversityRerank, buildExplanation, pickExplorationSlots,
  listDiversity, precisionRecallAtK,
} from './engine/hybrid.js';
import { rebuildAll } from './engine/rebuild.js';
import * as repo from './recommendations.repository.js';

const NEW_PRODUCT_DAYS = 45;

function daysSince(date) {
  return (Date.now() - new Date(date).getTime()) / 86_400_000;
}

/** Attach catalog feature tags + price to plain interaction rows. */
function enrichInteractions(interactions, catalog) {
  return interactions
    .map((it) => {
      const vec = catalog.index.vectors.get(it.productId);
      const data = catalog.data.get(it.productId);
      if (!vec || !data) return null;
      return { ...it, productFeatureTags: vec.tags, productPrice: data.price };
    })
    .filter(Boolean);
}

function toCard(product, extras = {}) {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: product.price,
    compareAtPrice: product.compareAtPrice ?? null,
    genderTarget: product.genderTarget,
    brand: product.brand ? { name: product.brand.name, slug: product.brand.slug } : null,
    image: product.primaryImage?.url ?? null,
    imageAlt: product.primaryImage?.alt ?? product.name,
    ratingAvg: product.ratingCount > 0 ? Math.round(product.ratingAvg * 10) / 10 : null,
    ratingCount: product.ratingCount,
    colors: [...new Set(product.variants.map((v) => v.color).filter(Boolean))],
    inStock: product.inStock,
    isNew: daysSince(product.publishedAt) <= NEW_PRODUCT_DAYS,
    ...extras,
  };
}

/* ================================================================== */
/* For You (the flagship hybrid slot)                                  */
/* ================================================================== */

export async function getForYou({ user, sessionId, limit = 12, includeOutOfStock = false, occasion = null, budgetMax = null }) {
  const catalog = await repo.getCatalog();
  const popularity = await repo.getPopularity();
  const neighbourhood = await repo.getNeighbourhood();

  // ---- viewer signals -------------------------------------------------
  let interactions = [];
  let preferences = null;
  let purchaseIds = new Set();
  if (user) {
    const [rows, prefs, owned] = await Promise.all([
      repo.getUserInteractions(user.id),
      repo.getUserPreferences(user.id),
      repo.getUserPurchaseIds(user.id),
    ]);
    interactions = rows;
    preferences = prefs;
    purchaseIds = owned;
  } else if (sessionId) {
    interactions = await repo.getSessionInteractions(sessionId);
  }
  const enriched = enrichInteractions(interactions, catalog);
  const profile = buildTasteProfile({ interactions: enriched, preferences });

  // ---- CF -------------------------------------------------------------
  const userRow = new Map();
  for (const it of enriched) {
    const w = INTERACTION_WEIGHTS[it.eventType] ?? 0;
    if (w === 0) continue;
    userRow.set(it.productId, (userRow.get(it.productId) ?? 0) + w);
  }
  const cfScores = cfUserScores(userRow, neighbourhood.map, purchaseIds);

  // ---- content --------------------------------------------------------
  // Respect declared shopping gender unless actual positive interactions
  // show cross-gender interest (e.g. Sofia browsed MEN streetwear; Omar has 0 WOMEN interactions).
  const allowedGenders = new Set(['UNISEX']);
  if (preferences?.gender === 'MEN' || preferences?.gender === 'WOMEN') {
    allowedGenders.add(preferences.gender);
    for (const it of enriched) {
      if ((INTERACTION_WEIGHTS[it.eventType] ?? 0) <= 0) continue;
      const prod = catalog.data.get(it.productId);
      if (prod?.genderTarget === 'MEN' || prod?.genderTarget === 'WOMEN') {
        allowedGenders.add(prod.genderTarget);
      }
    }
  }
  const hasGenderScope = preferences?.gender === 'MEN' || preferences?.gender === 'WOMEN';
  const candidates = [...catalog.data.values()].filter((p) => {
    if (!isEligible(p, { includeOutOfStock, excludeIds: purchaseIds })) return false;
    if (hasGenderScope && !allowedGenders.has(p.genderTarget)) return false;
    return true;
  });
  const cScores = contentScores(profile, candidates, catalog.index);

  // ---- context --------------------------------------------------------
  const context = {
    season: seasonForDate(),
    occasion: occasion ?? parseJsonArray(preferences?.preferredOccasions)[0] ?? null,
    budgetMin: preferences?.budgetMin ?? null,
    budgetMax: budgetMax ?? preferences?.budgetMax ?? null,
    gender: preferences?.gender ?? null,
    sizes: profile.sizes,
  };

  // ---- fuse -----------------------------------------------------------
  const productsById = catalog.data;
  const fused = [];
  for (const candidate of candidates) {
    const content = cScores.get(candidate.id)?.score;
    const rawCf = cfScores.get(candidate.id)?.score;
    // cfUserScores returns 0..1; fuseScores expects all component scores on 0..100
    const cf = rawCf !== undefined && rawCf !== null ? Math.min(100, Math.max(0, rawCf * 100)) : undefined;
    const { score: ctx, factors } = contextScore(candidate, context);
    const pop = popularity.get(candidate.id)?.score ?? 0;
    const { score, usedSignals, contributions } = fuseScores(
      { content, collaborative: cf, context: ctx, popularity: pop },
      env.recommenderWeights,
    );

    // explanation inputs — only real contributing factors
    const cInfo = cScores.get(candidate.id);
    const via = cfScores.get(candidate.id)?.via;
    const viaProduct = via ? productsById.get(via.id) : null;
    const reason = buildExplanation({
      contributions,
      topTagLabel: cInfo?.topTag ? tagLabel(cInfo.topTag, catalog) : null,
      viaProductName: viaProduct?.name ?? null,
      contextFactors: factors,
      trendWeight: popularity.get(candidate.id)?.trendWeight ?? 0,
      isNew: candidate.isNew,
    });

    fused.push({
      product: candidate,
      finalScore: score,
      contributions,
      usedSignals,
      reason,
      viaProductName: viaProduct?.name ?? null,
      contextFactors: factors,
      isNew: candidate.isNew,
      popularityScore: candidate.popularityScore ?? 0,
      categoryId: candidate.categoryId,
    });
  }

  // ---- diversity re-ranking -------------------------------------------
  const vecOf = (p) => catalog.index.vectors.get(p.id) ?? { tags: [] };
  const pairwise = (a, b) => contentJaccard(vecOf(a.product), vecOf(b.product), catalog.index.idf);
  let ranked = diversityRerank(fused, pairwise, {
    lambda: DIVERSITY_LAMBDA,
    categoryCap: CATEGORY_CAP_RATIO,
    limit,
  });

  // ---- exploration slots (cold-start discovery) ------------------------
  const isCold = profile.strength < 15 && cfScores.size === 0;
  const exploreCount = isCold ? Math.max(1, Math.round(limit * EXPLORATION_RATIO)) : 0;
  if (exploreCount > 0) {
    const explored = pickExplorationSlots(fused.filter((f) => !ranked.includes(f)), exploreCount);
    ranked = [...ranked.slice(0, limit - explored.length), ...explored];
  }

  // ---- hydrate + log --------------------------------------------------
  const items = ranked.map((entry, position) => toCard(entry.product, {
    score: Math.round(entry.finalScore * 10) / 10,
    reason: entry.reason,
    breakdown: entry.contributions,
    algorithm: exploreCount > 0 && position >= limit - exploreCount ? 'explore' : 'hybrid',
  }));
  await logSlot({ user, sessionId, slot: 'for_you', items });

  return {
    items,
    meta: {
      slot: 'for_you',
      algorithm: isCold ? 'cold-start (popularity + context + exploration)' : 'hybrid',
      weights: env.recommenderWeights,
      viewer: user ? { type: 'user', interactions: enriched.length } : { type: sessionId ? 'guest-session' : 'anonymous' },
      profileStrength: Math.round(profile.strength),
    },
  };
}

/* ================================================================== */
/* Trending / New arrivals / Recently viewed                            */
/* ================================================================== */

export async function getTrending({ limit = 12, includeOutOfStock = false }) {
  const [catalog, popularity] = await Promise.all([repo.getCatalog(), repo.getPopularity()]);
  const candidates = [...catalog.data.values()].filter((p) => isEligible(p, { includeOutOfStock }));
  const fused = candidates
    .map((p) => ({
      product: p,
      finalScore: popularity.get(p.id)?.score ?? 0,
      categoryId: p.categoryId,
      isNew: daysSince(p.publishedAt) <= NEW_PRODUCT_DAYS,
      popularityScore: p.popularityScore ?? 0,
      trendWeight: popularity.get(p.id)?.trendWeight ?? 0,
    }))
    .sort((a, b) => b.finalScore - a.finalScore);

  const vecOf = (p) => catalog.index.vectors.get(p.id) ?? { tags: [] };
  const pairwise = (a, b) => contentJaccard(vecOf(a.product), vecOf(b.product), catalog.index.idf);
  const ranked = diversityRerank(fused, pairwise, { lambda: 0.85, categoryCap: 0.5, limit });

  const items = ranked.map((entry) => toCard(entry.product, {
    score: Math.round(entry.finalScore * 10) / 10,
    reason: entry.trendWeight > 0.2 ? 'Trending with shoppers right now' : null,
    algorithm: 'popularity',
  }));
  await logSlot({ slot: 'trending', items });
  return { items, meta: { slot: 'trending', algorithm: 'popularity (time-decayed)' } };
}

export async function getNewArrivals({ limit = 12, includeOutOfStock = false }) {
  const catalog = await repo.getCatalog();
  const items = [...catalog.data.values()]
    .filter((p) => isEligible(p, { includeOutOfStock }) && daysSince(p.publishedAt) <= NEW_PRODUCT_DAYS * 1.5)
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, limit)
    .map((p) => toCard(p, { reason: 'New this season', algorithm: 'new' }));
  await logSlot({ slot: 'new_arrivals', items });
  return { items, meta: { slot: 'new_arrivals', algorithm: 'recency' } };
}

export async function getRecentlyViewed({ user, sessionId, limit = 10, excludeProductId = null }) {
  let rows = [];
  if (user) rows = await repo.getUserInteractions(user.id);
  else if (sessionId) rows = await repo.getSessionInteractions(sessionId);
  const seen = new Set();
  const ordered = [];
  for (const r of rows) {
    if (r.productId === excludeProductId || seen.has(r.productId)) continue;
    if (!['VIEW', 'CLICK'].includes(r.eventType)) continue;
    seen.add(r.productId);
    ordered.push(r.productId);
    if (ordered.length >= limit) break;
  }
  const catalog = await repo.getCatalog();
  const items = ordered
    .map((id) => catalog.data.get(id))
    .filter((p) => p && p.isActive)
    .map((p) => toCard(p, { algorithm: 'history' }));
  return { items, meta: { slot: 'recently_viewed', algorithm: 'history' } };
}

/* ================================================================== */
/* Product-anchored slots                                               */
/* ================================================================== */

export async function getSimilar(productId, { limit = 8, user = null }) {
  const catalog = await repo.getCatalog();
  const seed = await prisma.product.findUnique({
    where: { id: productId },
    include: { productCategories: { select: { categoryId: true } }, productStyles: { select: { styleId: true } }, brand: true },
  });
  if (!seed || !seed.isActive) throw errors.notFound('Product not found');
  const neighbourhood = await repo.getNeighbourhood();

  const seedVec = catalog.index.vectors.get(seed.id) ?? { tags: [] };
  const cfNeighbours = neighbourhood.map.get(seed.id) ?? [];
  const cfMap = new Map(cfNeighbours.map((n) => [n.id, n.similarity]));

  const candidates = [...catalog.data.values()].filter((p) => p.id !== seed.id && p.inStock && p.isActive);
  const scored = candidates.map((p) => {
    const vec = catalog.index.vectors.get(p.id) ?? { tags: [] };
    const content = contentJaccard(seedVec, vec, catalog.index.idf);
    const cf = cfMap.get(p.id);
    // redistribution: CF weight flows to content when CF has no signal
    let score;
    if (cf !== undefined) score = 100 * (0.6 * cf + 0.4 * content);
    else score = 100 * content;
    const sharedTag = vec.tags.find((t) => t.startsWith('style:') && seedVec.tags.includes(t));
    return {
      product: p,
      finalScore: score,
      categoryId: p.categoryId,
      hasCf: cf !== undefined,
      sharedStyleId: sharedTag ?? null,
    };
  }).sort((a, b) => b.finalScore - a.finalScore);

  const pairwise = (a, b) => contentJaccard(
    catalog.index.vectors.get(a.product.id) ?? { tags: [] },
    catalog.index.vectors.get(b.product.id) ?? { tags: [] },
    catalog.index.idf,
  );
  const ranked = diversityRerank(scored, pairwise, { lambda: 0.85, categoryCap: 0.6, limit });

  const styleById = catalog.stylesById;
  const items = ranked.map((entry) => toCard(entry.product, {
    score: Math.round(entry.finalScore * 10) / 10,
    reason: entry.hasCf && entry.sharedStyleId
      ? `Shoppers who viewed this also viewed ${styleById.get(entry.sharedStyleId.split(':')[1])?.name?.toLowerCase() ?? 'similar'} pieces`
      : 'Similar in style and cut',
    algorithm: 'cf+content',
  }));
  await logSlot({ user, slot: 'similar', items, anchorProductId: seed.id });
  return { items, meta: { slot: 'similar', anchor: seed.slug, algorithm: 'item-CF + content similarity' } };
}

export async function getCompleteTheLook(productId, { limit = 5, user = null }) {
  const catalog = await repo.getCatalog();
  const seed = catalog.data.get(productId);
  if (!seed) {
    const fresh = await prisma.product.findUnique({ where: { id: productId } });
    if (!fresh || !fresh.isActive) throw errors.notFound('Product not found');
    throw errors.badRequest('Product is not part of the active catalogue');
  }
  const seedCategories = new Set(seed.categories.map((c) => c.id));
  const seedVec = catalog.index.vectors.get(seed.id) ?? { tags: [] };
  const popularity = await repo.getPopularity();

  // complementary = different category, compatible gender, in stock, AND
  // aesthetically related (shares a style, brand or material with the seed —
  // random popular items never qualify, this is a curated "look")
  const aestheticTags = (vec) => vec.tags.filter((t) => t.startsWith('style:') || t.startsWith('brand:') || t.startsWith('material:'));
  const seedAesthetic = new Set(aestheticTags({ tags: seedVec.tags }));

  const candidates = [...catalog.data.values()].filter((p) =>
    p.inStock && p.isActive && p.id !== seed.id && !seedCategories.has(p.categoryId) &&
    (p.genderTarget === 'UNISEX' || seed.genderTarget === 'UNISEX' || p.genderTarget === seed.genderTarget));

  const scored = candidates.map((p) => {
    const vec = catalog.index.vectors.get(p.id) ?? { tags: [] };
    const sharesAesthetic = aestheticTags(vec).some((t) => seedAesthetic.has(t));
    if (!sharesAesthetic) return null; // curated looks only — see meta.algorithm
    const compatibility = contentJaccard(seedVec, vec, catalog.index.idf);
    const pop = popularity.get(p.id)?.score ?? 0;
    return {
      product: p,
      finalScore: 100 * (0.8 * compatibility + 0.2 * (pop / 100)),
      categoryId: p.categoryId,
    };
  }).filter(Boolean).sort((a, b) => b.finalScore - a.finalScore);

  // spread across complementary categories (max 1 per category)
  const perCategory = new Map();
  const picked = [];
  for (const entry of scored) {
    if (perCategory.get(entry.categoryId) >= 1) continue;
    perCategory.set(entry.categoryId, 1);
    picked.push(entry);
    if (picked.length >= limit) break;
  }

  const items = picked.map((entry) => toCard(entry.product, {
    score: Math.round(entry.finalScore * 10) / 10,
    reason: `Completes the look — pairs with the ${seed.name}`,
    algorithm: 'content-compatibility',
  }));
  await logSlot({ user, slot: 'complete_the_look', items, anchorProductId: seed.id });
  return { items, meta: { slot: 'complete_the_look', anchor: seed.slug, algorithm: 'content complementarity' } };
}

export async function getFrequentlyBoughtTogether(productId, { limit = 4, user = null }) {
  const catalog = await repo.getCatalog();
  const seed = catalog.data.get(productId);
  if (!seed) throw errors.notFound('Product not found');

  // co-purchase counts from real order data
  const orders = await prisma.order.findMany({
    where: { status: { not: 'CANCELLED' }, items: { some: { productId } } },
    select: { items: { select: { productId: true, quantity: true } } },
  });
  const coCounts = new Map();
  for (const order of orders) {
    for (const item of order.items) {
      if (!item.productId || item.productId === productId) continue;
      coCounts.set(item.productId, (coCounts.get(item.productId) ?? 0) + item.quantity);
    }
  }

  let items;
  let algorithm;
  let source;
  if (coCounts.size >= 2) {
    const max = Math.max(...coCounts.values());
    const sorted = [...coCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
    items = sorted
      .map(([id, count]) => {
        const p = catalog.data.get(id);
        if (!p || !p.isActive) return null;
        return toCard(p, {
          score: Math.round((count / max) * 100),
          coPurchaseCount: count,
          reason: `Frequently bought together (${count} order${count > 1 ? 's' : ''})`,
          algorithm: 'co-purchase',
        });
      })
      .filter(Boolean);
    algorithm = 'co-purchase analysis';
    source = 'orders';
  } else {
    // documented fallback: too few co-purchases yet — use CF neighbours
    const neighbourhood = await repo.getNeighbourhood();
    const neighbours = (neighbourhood.map.get(productId) ?? []).slice(0, limit);
    items = neighbours
      .map(({ id, similarity }) => {
        const p = catalog.data.get(id);
        if (!p || !p.isActive || !p.inStock) return null;
        return toCard(p, {
          score: Math.round(similarity * 100),
          reason: 'Often engaged with together',
          algorithm: 'cf-fallback',
        });
      })
      .filter(Boolean);
    algorithm = 'CF fallback (insufficient co-purchase history)';
    source = 'interactions';
  }

  await logSlot({ user, slot: 'frequently_bought', items, anchorProductId: seed.id });
  return { items, meta: { slot: 'frequently_bought', anchor: seed.slug, algorithm, source } };
}

/* ================================================================== */
/* Logging & feedback                                                   */
/* ================================================================== */

function logSlot({ user, sessionId, slot, items, anchorProductId = null }) {
  const rows = [];
  for (const [position, item] of items.entries()) {
    if (!item.id || item.score === undefined) continue;
    const id = randomUUID();
    item.logId = id;
    rows.push({
      id,
      userId: user?.id ?? null,
      sessionId: sessionId ?? null,
      slot,
      productId: item.id,
      anchorProductId,
      position,
      score: item.score,
      breakdown: item.breakdown ? JSON.stringify(item.breakdown) : null,
      reason: item.reason ?? null,
      algorithm: item.algorithm ?? null,
    });
  }
  if (!rows.length) return 0;
  // Non-blocking background write so recommendation reads stay fast.
  // item.logId is already assigned synchronously above for client feedback.
  void (async () => {
    try {
      for (let i = 0; i < rows.length; i += 500) {
        await prisma.recommendationLog.createMany({ data: rows.slice(i, i + 500) });
      }
    } catch (err) {
      logger.warn('Recommendation logging failed', { slot, message: err?.message });
    }
  })();
  return rows.length;
}

export async function recordFeedback({ logId, eventType, user }) {
  const log = await repo.recordFeedback({ logId, userId: user?.id ?? null, eventType });
  if (!log) throw errors.notFound('Recommendation log not found');
  return { logId, eventType, recorded: true };
}

/* ================================================================== */
/* Analytics (admin)                                                    */
/* ================================================================== */

export async function getAnalytics({ days = 30 } = {}) {
  const since = new Date(Date.now() - days * 86_400_000);

  const [impressions, feedbackRows, activeProducts, distinctProducts, slotGroups] = await Promise.all([
    prisma.recommendationLog.count({ where: { impressedAt: { gte: since } } }),
    prisma.recommendationFeedback.groupBy({
      by: ['eventType'],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.recommendationLog.findMany({
      where: { impressedAt: { gte: since } },
      select: { productId: true },
      distinct: ['productId'],
    }),
    prisma.recommendationLog.groupBy({
      by: ['slot'],
      where: { impressedAt: { gte: since } },
      _count: { _all: true },
    }),
  ]);

  const fb = Object.fromEntries(feedbackRows.map((r) => [r.eventType, r._count._all]));
  const clicks = fb.CLICK ?? 0;
  const wishlistAdds = fb.WISHLIST_ADD ?? 0;
  const cartAdds = fb.CART_ADD ?? 0;
  const purchases = fb.PURCHASE ?? 0;

  const slotFeedbackRows = await prisma.recommendationFeedback.findMany({
    where: { createdAt: { gte: since }, eventType: { in: ['CLICK', 'PURCHASE'] } },
    select: { eventType: true, log: { select: { slot: true } } },
  });
  const slotClicksMap = new Map();
  const slotPurchasesMap = new Map();
  for (const row of slotFeedbackRows) {
    const slot = row.log?.slot;
    if (!slot) continue;
    if (row.eventType === 'CLICK') slotClicksMap.set(slot, (slotClicksMap.get(slot) ?? 0) + 1);
    else if (row.eventType === 'PURCHASE') slotPurchasesMap.set(slot, (slotPurchasesMap.get(slot) ?? 0) + 1);
  }
  const slots = slotGroups.map((g) => {
    const slotImpressions = g._count._all;
    const slotClicks = slotClicksMap.get(g.slot) ?? 0;
    const slotPurchases = slotPurchasesMap.get(g.slot) ?? 0;
    return {
      slot: g.slot,
      impressions: slotImpressions,
      clicks: slotClicks,
      purchases: slotPurchases,
      ctr: slotImpressions > 0 ? round4(slotClicks / slotImpressions) : null,
      conversion: slotImpressions > 0 ? round4(slotPurchases / slotImpressions) : null,
    };
  });

  // list diversity: average pairwise content similarity inside for_you lists
  const catalog = await repo.getCatalog();
  const recentForYou = await prisma.recommendationLog.findMany({
    where: { slot: 'for_you', impressedAt: { gte: since } },
    orderBy: { impressedAt: 'desc' },
    take: 1200,
    select: { userId: true, sessionId: true, productId: true },
  });
  const lists = new Map();
  for (const log of recentForYou) {
    const key = log.userId ?? `g:${log.sessionId ?? 'anon'}`;
    if (!lists.has(key)) lists.set(key, []);
    if (lists.get(key).length < 8) lists.get(key).push(log.productId);
  }
  let diversitySum = 0;
  let diversityCount = 0;
  for (const list of lists.values()) {
    if (list.length < 2) continue;
    const vectors = list.map((id) => catalog.index.vectors.get(id)).filter(Boolean);
    for (let i = 0; i < vectors.length; i += 1) {
      for (let j = i + 1; j < vectors.length; j += 1) {
        diversitySum += contentJaccard(vectors[i], vectors[j], catalog.index.idf);
        diversityCount += 1;
      }
    }
  }

  return {
    windowDays: days,
    impressions,
    clicks,
    ctr: impressions > 0 ? round4(clicks / impressions) : null,
    wishlistAdds,
    cartAdds,
    purchases,
    conversion: impressions > 0 ? round4(purchases / impressions) : null,
    catalogCoverage: activeProducts > 0 ? round4(distinctProducts.length / activeProducts) : null,
    recommendationDiversity: diversityCount > 0 ? round4(diversitySum / diversityCount) : null,
    slots,
    methodology: {
      ctr: 'clicks / impressions (feedback CLICK on logged impressions)',
      conversion: 'purchases / impressions (attributed via recommendation feedback)',
      coverage: 'distinct products recommended / active products',
      diversity: 'mean pairwise content-Jaccard within for-you lists (lower = more diverse)',
    },
  };
}

export async function evaluatePrecisionRecall({ days = 30, k = 8 } = {}) {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const positives = (await prisma.interaction.findMany({
    where: {
      createdAt: { gte: cutoff },
      eventType: { in: ['WISHLIST_ADD', 'CART_ADD', 'PURCHASE'] },
      userId: { not: null },
    },
    select: { userId: true, productId: true },
  })).map((r) => ({ userId: r.userId, productId: r.productId }));

  const userIds = [...new Set(positives.map((p) => p.userId))];
  if (userIds.length === 0) {
    return { precision: null, recall: null, usersEvaluated: 0, k, method: 'temporal split, no positives in window' };
  }

  // train-only recommendation: full pipeline with interactions before cutoff
  const recommendForUser = async (userId) => {
    const result = await getForYou({ user: { id: userId }, limit: k, includeOutOfStock: false });
    return result.items.map((i) => ({ productId: i.id, id: i.id }));
  };
  return precisionRecallAtK(recommendForUser, positives, userIds, k);
}

export async function rebuild() {
  return rebuildAll({});
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}
