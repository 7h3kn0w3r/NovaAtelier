/**
 * Offline rebuild job: recomputes the item-item CF similarity table and
 * denormalised popularity scores in one batch pass.
 *
 * Runs: at seed time, via POST /api/admin/recommendations/rebuild, and
 * opportunistically when the cached neighbourhood is stale and empty.
 */
import { prisma } from '../../../config/prisma.js';
import { env } from '../../../config/env.js';
import { logger } from '../../../utils/logger.js';
import { INTERACTION_WEIGHTS } from '../../../../../../packages/shared/constants.js';
import { buildInteractionMatrix, computeItemNeighbourhoods } from './collaborative.js';
import { engagementScores, popularityScores } from './popularity.js';
import { invalidateRecommendationCaches } from '../recommendations.repository.js';

export async function rebuildAll({ lookbackDays = 180 } = {}) {
  const started = Date.now();

  // 1. load weighted interactions in ONE query
  const cutoff = new Date(Date.now() - lookbackDays * 86_400_000);
  const rows = await prisma.interaction.findMany({
    where: { createdAt: { gte: cutoff }, userId: { not: null } },
    select: { userId: true, productId: true, eventType: true, createdAt: true },
  });
  const interactions = rows.map((r) => ({
    userId: r.userId,
    productId: r.productId,
    weight: INTERACTION_WEIGHTS[r.eventType] ?? 0,
    createdAt: r.createdAt,
  }));

  // 2. CF neighbourhoods in memory
  const matrix = buildInteractionMatrix(interactions);
  const neighbourhoods = computeItemNeighbourhoods(matrix, env.cfTopN);

  // 3. persist top-N pairs transactionally
  const pairRows = [];
  for (const [productIdA, neighbours] of neighbourhoods) {
    for (const { id: productIdB, similarity } of neighbours) {
      pairRows.push({ productIdA, productIdB, similarity, method: 'cf' });
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.productSimilarity.deleteMany({});
    // SQLite has a variable limit (~999) — chunk the inserts
    for (let i = 0; i < pairRows.length; i += 500) {
      await tx.productSimilarity.createMany({ data: pairRows.slice(i, i + 500) });
    }
  });

  // 4. denormalised popularity scores (engagement lookback window)
  const products = await prisma.product.findMany({
    select: { id: true, ratingAvg: true, ratingCount: true },
  });
  const engagement = engagementScores(interactions, env.popularityHalfLifeDays, env.engagementLookbackDays);
  const popularity = popularityScores(products, engagement, env.popularityHalfLifeDays);
  let updated = 0;
  for (const [productId, { score }] of popularity) {
    await prisma.product.update({ where: { id: productId }, data: { popularityScore: score } }).catch(() => {});
    updated += 1;
  }

  // 5. drop caches so the next request rebuilds fresh
  await invalidateRecommendationCaches();

  const stats = {
    interactionsConsidered: interactions.length,
    users: matrix.users.size,
    items: matrix.items.size,
    pairsKept: pairRows.length,
    productsScored: updated,
    durationMs: Date.now() - started,
  };
  logger.info('Recommendation rebuild complete', stats);
  return stats;
}
