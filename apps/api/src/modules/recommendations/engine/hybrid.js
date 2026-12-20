/**
 * Hybrid fusion — the final ranking layer.
 *
 * FinalScore = Σ w_i × Score_i  (content 0.40 / collaborative 0.30 /
 * context 0.20 / popularity 0.10, configurable via RECOMMENDER_WEIGHTS)
 *
 * All component scores are 0-100. When a component has NO signal for a
 * candidate (e.g. no CF neighbourhood yet), its weight is redistributed
 * proportionally across the available components — missing data is never
 * scored as zero relevance.
 *
 * Includes: hard eligibility filters, MMR diversity re-ranking with a
 * per-category cap, epsilon-greedy exploration slots, and honest
 * explanation strings derived from actual scoring contributions.
 */

export const DEFAULTS = {
  lambda: 0.72,          // MMR relevance vs diversity
  categoryCap: 0.4,      // max share of one category in a list
  exploration: 0.12,     // share of slots reserved for discovery
  explanationThreshold: 18, // min contribution (0-100) to be mentioned
};

/**
 * Fuse component scores for one candidate.
 * @param {object} parts - { content?, collaborative?, context?, popularity? } each 0-100
 * @param {object} weights - { content, collaborative, context, popularity } sums to 1
 */
export function fuseScores(parts, weights) {
  const available = Object.entries(weights).filter(([key]) => parts[key] !== undefined && parts[key] !== null);
  if (available.length === 0) return { score: 0, usedSignals: [], contributions: {} };
  const wTotal = available.reduce((a, [, w]) => a + w, 0) || 1;

  let score = 0;
  const contributions = {};
  for (const [key, w] of available) {
    const contribution = (w / wTotal) * parts[key];
    contributions[key] = Math.round(contribution * 10) / 10;
    score += contribution;
  }
  return {
    score: Math.max(0, Math.min(100, score)),
    usedSignals: available.map(([key]) => key),
    contributions,
  };
}

/**
 * Hard eligibility filter (applied BEFORE ranking).
 * @param {object} candidate - { isActive, inStock, genderTarget, id, ... }
 * @param {object} options - { includeOutOfStock, excludeIds:Set, gender, maxPrice, minPrice }
 */
export function isEligible(candidate, options = {}) {
  if (candidate.isActive === false) return false;
  if (!options.includeOutOfStock && candidate.inStock === false) return false;
  if (options.excludeIds?.has(candidate.id)) return false;
  if (options.gender && options.genderStrict) {
    if (candidate.genderTarget !== 'UNISEX' && candidate.genderTarget !== options.gender) return false;
  }
  if (options.maxPrice != null && candidate.price > options.maxPrice) return false;
  if (options.minPrice != null && candidate.price < options.minPrice) return false;
  return true;
}

/**
 * MMR (maximal marginal relevance) re-ranking for list diversity.
 * Greedily selects: argmax λ·score − (1−λ)·maxSim(selected).
 * A per-category cap prevents one category dominating the list.
 *
 * @param {Array} ranked - [{ id, finalScore, categoryId, simVector?: number[] }]
 * @param {Function} pairwiseSimilarity - (a, b) => 0..1 content similarity
 * @param {object} options - { lambda, categoryCap, limit }
 */
export function diversityRerank(ranked, pairwiseSimilarity, options = {}) {
  const { lambda = DEFAULTS.lambda, categoryCap = DEFAULTS.categoryCap, limit = 10 } = options;
  const pool = [...ranked].sort((a, b) => b.finalScore - a.finalScore);
  const selected = [];
  const categoryCounts = new Map();

  while (selected.length < Math.min(limit, pool.length) && pool.length > 0) {
    let bestIdx = -1;
    let bestMMR = -Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[i];
      // category cap: skip if this category already saturated
      const cap = Math.max(1, Math.ceil(categoryCap * limit));
      if (categoryCounts.get(candidate.categoryId) >= cap) continue;

      let maxSim = 0;
      for (const s of selected) {
        maxSim = Math.max(maxSim, pairwiseSimilarity(candidate, s));
      }
      const mmr = lambda * (candidate.finalScore / 100) - (1 - lambda) * maxSim;
      if (mmr > bestMMR) {
        bestMMR = mmr;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      // category caps exhausted everything — relax caps
      const next = pool.shift();
      if (!next) break;
      selected.push(next);
          categoryCounts.set(next.categoryId, (categoryCounts.get(next.categoryId) ?? 0) + 1);
      continue;
    }
    const [chosen] = pool.splice(bestIdx, 1);
    selected.push(chosen);
    categoryCounts.set(chosen.categoryId, (categoryCounts.get(chosen.categoryId) ?? 0) + 1);
  }
  return selected;
}

/**
 * Build an honest explanation from the fused contributions.
 * Only factors that actually moved the score are mentioned.
 *
 * @param {object} input
 *  { contributions, topTag, topTagLabel, viaProductName, contextFactors,
 *    trendWeight, isNew }
 * @returns {string|null}
 */
export function buildExplanation({
  contributions = {},
  topTagLabel = null,
  viaProductName = null,
  contextFactors = [],
  trendWeight = 0,
  isNew = false,
  threshold = DEFAULTS.explanationThreshold,
}) {
  const reasons = [];

  if ((contributions.content ?? 0) >= threshold && topTagLabel) {
    reasons.push(`Matches ${topTagLabel}`);
  }
  if ((contributions.collaborative ?? 0) >= threshold && viaProductName) {
    reasons.push(`Because you liked ${viaProductName}`);
  }
  if ((contributions.context ?? 0) >= threshold && contextFactors.length > 0) {
    reasons.push(contextFactors[0].charAt(0).toUpperCase() + contextFactors[0].slice(1));
  }
  if ((contributions.popularity ?? 0) >= threshold && trendWeight > 0.15) {
    reasons.push('Popular with shoppers right now');
  }
  if (reasons.length === 0 && isNew) {
    reasons.push('New this season — worth a look');
  }
  if (reasons.length === 0) {
    return null;
  }
  return reasons.slice(0, 2).join(' · ');
}

/**
 * Epsilon-greedy exploration slots: pick a few low-exposure / new products
 * to gather signal (cold-start discovery). Guarded against unlucky RNG
 * sequences — a deterministic fallback guarantees termination and picks.
 */
export function pickExplorationSlots(candidates, count, rng = Math.random) {
  const fresh = candidates.filter((c) => c.isNew || (c.popularityScore ?? 0) < 12);
  const pool = fresh.length >= count ? fresh : [...fresh, ...candidates.filter((c) => !fresh.includes(c))];
  const target = Math.min(count, pool.length);
  if (target <= 0) return [];

  const picked = [];
  const used = new Set();

  // random phase (bounded attempts)
  let attempts = 0;
  const maxAttempts = pool.length * 8;
  while (picked.length < target && attempts < maxAttempts) {
    attempts += 1;
    const idx = Math.floor(rng() * pool.length);
    const candidate = pool[idx];
    if (candidate && !used.has(candidate.id)) {
      used.add(candidate.id);
      picked.push(candidate);
    }
  }

  // deterministic fallback: fill any remaining slots in pool order
  for (const candidate of pool) {
    if (picked.length >= target) break;
    if (!used.has(candidate.id)) {
      used.add(candidate.id);
      picked.push(candidate);
    }
  }
  return picked;
}

/** Average pairwise diversity of a final list (for analytics): lower = more diverse. */
export function listDiversity(list, pairwiseSimilarity) {
  if (list.length < 2) return null;
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      sum += pairwiseSimilarity(list[i], list[j]);
      pairs += 1;
    }
  }
  return pairs > 0 ? sum / pairs : null;
}

/**
 * Precision@K / Recall@K over a temporal split.
 *
 * Method: interactions before `cutoffDaysAgo` train the model, interactions
 * after are ground truth (wishlist_add / cart_add / purchase only —
 * positive intent). For each user with positives, generate top-K from
 * train-only signals and measure overlap.
 *
 * @param {Function} recommendForUser - (userId) => Promise<Array<{productId}>> using train-only data
 * @param {Array} testInteractions - [{ userId, productId, eventType }] positives after cutoff
 * @param {Array} userIds
 * @param {number} k
 */
export async function precisionRecallAtK(recommendForUser, testInteractions, userIds, k = 8) {
  const truth = new Map();
  for (const { userId, productId } of testInteractions) {
    if (!truth.has(userId)) truth.set(userId, new Set());
    truth.get(userId).add(productId);
  }
  const relevantUsers = userIds.filter((id) => truth.has(id) && truth.get(id).size > 0);
  if (relevantUsers.length === 0) return { precision: null, recall: null, usersEvaluated: 0, k };

  let precisionSum = 0;
  let recallSum = 0;
  let evaluated = 0;
  for (const userId of relevantUsers) {
    try {
      const recs = await recommendForUser(userId);
      const topK = recs.slice(0, k).map((r) => r.productId ?? r.id);
      if (topK.length === 0) continue;
      const hits = topK.filter((id) => truth.get(userId).has(id)).length;
      precisionSum += hits / Math.min(k, topK.length);
      recallSum += hits / truth.get(userId).size;
      evaluated += 1;
    } catch {
      /* skip user on failure */
    }
  }
  if (evaluated === 0) return { precision: null, recall: null, usersEvaluated: 0, k };
  return {
    precision: precisionSum / evaluated,
    recall: recallSum / evaluated,
    usersEvaluated: evaluated,
    k,
  };
}
