/**
 * Popularity scoring with time decay + Bayesian rating smoothing.
 *
 * Engagement = Σ interaction weights × 2^(-Δdays / halfLife) over a
 * lookback window, so recent activity dominates.
 * Rating = Bayesian mean (shrinks products with few reviews toward the
 * catalogue prior) — never fabricates ratings where none exist.
 */

export const RATING_PRIOR = 4.0;
export const RATING_PRIOR_WEIGHT = 5;

/**
 * @param {Array} interactions - [{ productId, weight, createdAt }] (pre-filtered to lookback)
 * @param {number} halfLifeDays
 * @param {number} lookbackDays
 * @returns {Map<productId, number>} raw engagement (unnormalised)
 */
export function engagementScores(interactions, halfLifeDays = 21, lookbackDays = 90) {
  const now = Date.now();
  const cutoff = now - lookbackDays * 86_400_000;
  const out = new Map();
  for (const { productId, weight, createdAt } of interactions) {
    const t = new Date(createdAt).getTime();
    if (t < cutoff || !weight) continue;
    const daysAgo = Math.max(0, (now - t) / 86_400_000);
    const decayed = weight * Math.pow(2, -daysAgo / halfLifeDays);
    out.set(productId, (out.get(productId) ?? 0) + decayed);
  }
  return out;
}

/** Bayesian-smoothed rating in [1,5]; null when no reviews exist. */
export function bayesianRating(ratingAvg, ratingCount) {
  if (!ratingCount || ratingCount <= 0) return null;
  const mean = ratingAvg ?? 0;
  return (mean * ratingCount + RATING_PRIOR * RATING_PRIOR_WEIGHT) / (ratingCount + RATING_PRIOR_WEIGHT);
}

/**
 * Final popularity score 0-100 per product.
 * @param {Array} products - [{ id, ratingAvg, ratingCount }]
 * @param {Map} engagement - from engagementScores
 * @returns {Map<productId, { score, trendWeight }>}
 */
export function popularityScores(products, engagement, halfLifeDays = 21) {
  let maxEngagement = 0;
  for (const v of engagement.values()) maxEngagement = Math.max(maxEngagement, v);
  // floor the normaliser so a single lonely product doesn't score 100
  const normaliser = Math.max(maxEngagement, 20);

  // rating normalisation: map [3.2 .. 4.8] bayesian range to [0..1]
  const out = new Map();
  for (const p of products) {
    const eng = (engagement.get(p.id) ?? 0) / normaliser;
    const bayes = bayesianRating(p.ratingAvg, p.ratingCount);
    const ratingNorm = bayes == null ? null : Math.min(1, Math.max(0, (bayes - 3.2) / 1.6));

    const parts = [];
    parts.push([0.65, Math.min(1, eng)]);
    if (ratingNorm != null) parts.push([0.35, ratingNorm]);
    const wTotal = parts.reduce((a, [w]) => a + w, 0);
    const score = 100 * (parts.reduce((a, [w, v]) => a + w * v, 0) / wTotal);
    out.set(p.id, { score, trendWeight: eng });
  }
  return out;
}
