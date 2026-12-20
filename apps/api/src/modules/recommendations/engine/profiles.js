/**
 * User taste profile construction.
 *
 * Blends two signal families into one tag-weight vector:
 *  1. Declared preferences (style quiz) — weight QUIZ_WEIGHT per tag
 *  2. Behavioural interactions — VIEW 1, CLICK 2, WISHLIST_ADD 4,
 *     CART_ADD 5, PURCHASE 8 (negatives subtract), with a soft
 *     exponential time decay so recent behaviour dominates.
 */
import { INTERACTION_WEIGHTS } from '../../../../../../packages/shared/constants.js';

export const QUIZ_TAG_WEIGHT = 5;
const DECAY_TAU_DAYS = 60; // behavioural half-life-ish

function decay(daysAgo, tau = DECAY_TAU_DAYS) {
  return Math.exp(-daysAgo / tau);
}

/**
 * @param {object} input
 * @param {Array}  input.interactions - [{ productId, eventType, createdAt, productFeatureTags }]
 * @param {object} [input.preferences] - resolved UserPreference with style/brand/category joins
 * @returns {object} profile
 */
export function buildTasteProfile({ interactions = [], preferences = null }) {
  const tagWeights = new Map();
  const addTag = (tag, w) => tagWeights.set(tag, (tagWeights.get(tag) ?? 0) + w);

  // ---- declared preferences (quiz) --------------------------------
  if (preferences) {
    for (const s of preferences.styles ?? []) addTag(`style:${s.styleId}`, QUIZ_TAG_WEIGHT);
    for (const b of preferences.brands ?? []) addTag(`brand:${b.brandId}`, QUIZ_TAG_WEIGHT);
    for (const c of preferences.categories ?? []) addTag(`cat:${c.categoryId}`, QUIZ_TAG_WEIGHT);
    for (const color of parseJsonArray(preferences.preferredColors)) addTag(`color:${color}`, QUIZ_TAG_WEIGHT * 0.8);
    for (const occ of parseJsonArray(preferences.preferredOccasions)) addTag(`occasion:${occ}`, QUIZ_TAG_WEIGHT * 0.6);
    for (const season of parseJsonArray(preferences.preferredSeasons)) {
      if (season !== 'ALL') addTag(`season:${season}`, QUIZ_TAG_WEIGHT * 0.5);
    }
  }

  // ---- behavioural interactions ----------------------------------
  let priceWeightedSum = 0;
  let priceWeightTotal = 0;
  const now = Date.now();
  for (const it of interactions) {
    const base = INTERACTION_WEIGHTS[it.eventType] ?? 0;
    if (base === 0) continue;
    const daysAgo = Math.max(0, (now - new Date(it.createdAt).getTime()) / 86_400_000);
    const w = base * decay(daysAgo);
    for (const tag of it.productFeatureTags ?? []) {
      if (tag === 'season:ALL') continue;
      addTag(tag, w);
    }
    if (it.productPrice && base > 0) {
      priceWeightedSum += it.productPrice * w;
      priceWeightTotal += w;
    }
  }

  // clamp negatives at 0 — a disliked tag is absent, not anti-recommended
  for (const [tag, w] of tagWeights) if (w < 0) tagWeights.set(tag, 0);

  const interactedPrices = interactions
    .filter((i) => (INTERACTION_WEIGHTS[i.eventType] ?? 0) > 0 && i.productPrice)
    .map((i) => i.productPrice);
  const declaredAvg = averageBudget(preferences);
  const behaviouralAvg = priceWeightTotal > 0 ? priceWeightedSum / priceWeightTotal : null;
  // behavioural signal is stronger when it exists
  const avgPrice = behaviouralAvg ?? declaredAvg ?? null;

  return {
    tagWeights,
    avgPrice,
    gender: preferences?.gender ?? null,
    sizes: new Set((preferences?.sizes ?? []).map((s) => s.value)),
    budgetMin: preferences?.budgetMin ?? null,
    budgetMax: preferences?.budgetMax ?? null,
    hasQuiz: Boolean(preferences && ((preferences.styles?.length ?? 0) > 0 || (preferences.brands?.length ?? 0) > 0 || (preferences.categories?.length ?? 0) > 0)),
    hasBehaviour: interactions.length > 0,
    strength: [...tagWeights.values()].reduce((a, b) => a + b, 0),
  };
}

/**
 * Content-based score of every candidate against a profile.
 * score = 100 * (0.70 * idf-weighted tag cosine + 0.15 * price fit + 0.15 * gender fit)
 * Returns Map productId -> { score, topTag, topTagWeight }
 */
export function contentScores(profile, candidates, catalogIndex) {
  const out = new Map();
  if (profile.tagWeights.size === 0 && profile.avgPrice == null) return out;

  // profile norm over idf space
  let profileNorm = 0;
  for (const [tag, w] of profile.tagWeights) {
    profileNorm += (w * (catalogIndex.idf.get(tag) ?? 1)) ** 2;
  }
  profileNorm = Math.sqrt(profileNorm) || 1;

  for (const candidate of candidates) {
    const vec = catalogIndex.vectors.get(candidate.id);
    if (!vec) continue;

    // idf-weighted cosine over shared tags
    let dot = 0;
    let vecNorm = 0;
    let topTag = null;
    let topTagWeight = 0;
    for (const tag of vec.tags) {
      const idf = catalogIndex.idf.get(tag) ?? 1;
      vecNorm += idf * idf;
      const pw = profile.tagWeights.get(tag);
      if (pw) {
        const contribution = pw * idf;
        dot += contribution * idf;
        if (contribution > topTagWeight) {
          topTagWeight = contribution;
          topTag = tag;
        }
      }
    }
    vecNorm = Math.sqrt(vecNorm) || 1;
    const tagCos = dot / (profileNorm * vecNorm);

    // price fit: gaussian around profile average price (or budget midpoint)
    let priceFit = null;
    const centre = profile.avgPrice ?? midpoint(profile.budgetMin, profile.budgetMax);
    if (centre) {
      const sigma = Math.max(2500, centre * 0.55);
      priceFit = Math.exp(-((vec.price - centre) ** 2) / (2 * sigma * sigma));
      if (profile.budgetMax && vec.price > profile.budgetMax) {
        priceFit *= Math.max(0, 1 - (vec.price - profile.budgetMax) / profile.budgetMax); // over-budget penalty
      }
    }

    // gender fit: null when no signal (handled by renormalisation)
    let genderFit = null;
    if (profile.gender) {
      genderFit = vec.gender === 'UNISEX' || vec.gender === profile.gender ? 1 : 0.15;
    }

    // weighted mean over available facets (missing ≠ zero relevance)
    const parts = [];
    parts.push([0.7, tagCos]);
    if (priceFit !== null) parts.push([0.15, priceFit]);
    if (genderFit !== null) parts.push([0.15, genderFit]);
    const wTotal = parts.reduce((a, [w]) => a + w, 0);
    const score = 100 * (parts.reduce((a, [w, v]) => a + w * v, 0) / wTotal);

    out.set(candidate.id, { score, topTag, topTagWeight });
  }
  return out;
}

function averageBudget(prefs) {
  if (!prefs?.budgetMin || !prefs?.budgetMax) return null;
  return (prefs.budgetMin + prefs.budgetMax) / 2;
}

function midpoint(min, max) {
  if (min == null && max == null) return null;
  if (min == null) return max;
  if (max == null) return min;
  return (min + max) / 2;
}

export function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
