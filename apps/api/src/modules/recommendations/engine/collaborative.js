/**
 * Item-based Collaborative Filtering over implicit feedback.
 *
 * 1. Build a signed user x product matrix from weighted interactions
 *    (view 1, click 2, wishlist 4, cart 5, purchase 8, dislike -5).
 * 2. Cosine similarity between product column vectors (signed values let
 *    dislikes contribute negative correlation).
 * 3. Similarities are rescaled from [-1,1] to [0,1] for score fusion.
 * 4. A user's CF score for a candidate = weighted average similarity to
 *    the items they engaged with (already-owned items excluded).
 *
 * Everything is computed in-memory from batch queries — never per-product
 * query loops. Results persist to ProductSimilarity (top-N per item).
 */

export function buildInteractionMatrix(interactions) {
  /** Map<userId, Map<productId, weight>> (signed, aggregated) */
  const users = new Map();
  for (const { userId, productId, weight } of interactions) {
    if (!userId || !weight) continue;
    let row = users.get(userId);
    if (!row) {
      row = new Map();
      users.set(userId, row);
    }
    row.set(productId, (row.get(productId) ?? 0) + weight);
  }

  /** Map<productId, Map<userId, weight>> (transposed for item-item) */
  const items = new Map();
  for (const [userId, row] of users) {
    for (const [productId, weight] of row) {
      let col = items.get(productId);
      if (!col) {
        col = new Map();
        items.set(productId, col);
      }
      col.set(userId, weight);
    }
  }
  return { users, items };
}

/**
 * Cosine similarity between two item columns (signed).
 * @returns {{ cos: number, commonUsers: number }} cos in [-1, 1]
 */
export function cosineSimilarityDetailed(colA, colB) {
  // iterate the smaller column for efficiency
  const [small, large] = colA.size <= colB.size ? [colA, colB] : [colB, colA];
  let dot = 0;
  let normA = 0;
  let normB = 0;
  let commonUsers = 0;
  for (const w of colA.values()) normA += w * w;
  for (const w of colB.values()) normB += w * w;
  for (const [user, w] of small) {
    const other = large.get(user);
    if (other !== undefined) {
      dot += w * other;
      commonUsers += 1;
    }
  }
  if (normA === 0 || normB === 0) return { cos: 0, commonUsers };
  return { cos: dot / (Math.sqrt(normA) * Math.sqrt(normB)), commonUsers };
}

/** Back-compat wrapper. */
export function cosineSimilarity(colA, colB) {
  return cosineSimilarityDetailed(colA, colB).cos;
}

/** Rescale cosine [-1,1] to similarity [0,1]. */
export function rescale(cos) {
  return (cos + 1) / 2;
}

/**
 * Significance weight (Spiliopoulou): similarity only counts when items
 * co-occur across several users. Two single-user items sharing their only
 * user would otherwise cosine to 1.0 — pure noise as "similarity".
 */
export function significanceWeight(commonUsers, cap = 5) {
  return Math.min(commonUsers, cap) / cap;
}

/**
 * Compute the full item-item similarity neighbourhood.
 * Quality gate on raw cosine (> 0.25 = genuinely positively correlated),
 * then significance weighting dampens thin evidence. With small user
 * bases the cap is lowered so real overlap still surfaces.
 *
 * @param {object} matrix - from buildInteractionMatrix
 * @param {number} topN - neighbours kept per item
 * @returns {Map<productId, Array<{id, similarity}>>} sorted desc
 */
export function computeItemNeighbourhoods(matrix, topN = 20) {
  const { items } = matrix;
  const itemIds = [...items.keys()];
  const neighbours = new Map();
  for (const id of itemIds) neighbours.set(id, []);

  for (let i = 0; i < itemIds.length; i += 1) {
    for (let j = i + 1; j < itemIds.length; j += 1) {
      const a = itemIds[i];
      const b = itemIds[j];
      const { cos, commonUsers } = cosineSimilarityDetailed(items.get(a), items.get(b));
      if (cos <= 0.25) continue; // below positive-correlation quality gate
      const similarity = rescale(cos) * significanceWeight(commonUsers, 3);
      if (similarity <= 0.15) continue; // noise floor after weighting
      pushCapped(neighbours.get(a), { id: b, similarity }, topN);
      pushCapped(neighbours.get(b), { id: a, similarity }, topN);
    }
  }
  for (const list of neighbours.values()) list.sort((x, y) => y.similarity - x.similarity);
  return neighbours;
}

function pushCapped(list, entry, cap) {
  if (list.length < cap) {
    list.push(entry);
    return;
  }
  // replace the weakest if stronger
  let minIdx = 0;
  for (let k = 1; k < list.length; k += 1) {
    if (list[k].similarity < list[minIdx].similarity) minIdx = k;
  }
  if (list[minIdx].similarity < entry.similarity) list[minIdx] = entry;
}

/**
 * CF preference scores for one user.
 * @param {Map} userRow - Map<productId, weight> for this user
 * @param {Map} neighbourhood - from computeItemNeighbourhoods
 * @param {Set<string>} ownedIds - items to exclude (already bought/owned)
 * @returns {Map<productId, { score, via: {id, similarity, weight} }>}
 */
export function cfUserScores(userRow, neighbourhood, ownedIds = new Set()) {
  const positive = [...userRow.entries()].filter(([id, w]) => w > 0 && !ownedIds.has(id));
  const out = new Map();
  if (positive.length === 0) return out;

  for (const [itemId, weight] of positive) {
    const neighbours = neighbourhood.get(itemId);
    if (!neighbours) continue;
    for (const { id, similarity } of neighbours) {
      if (ownedIds.has(id)) continue;
      if (userRow.has(id) && userRow.get(id) > 0) continue; // already engaged
      const contribution = weight * similarity;
      const existing = out.get(id);
      if (existing) {
        existing.weightSum += weight * similarity;
        existing.weightTotal += weight;
        if (contribution > existing.contribution) {
          existing.contribution = contribution;
          existing.via = { id: itemId, similarity, weight };
        }
      } else {
        out.set(id, {
          weightSum: contribution,
          weightTotal: weight,
          contribution,
          via: { id: itemId, similarity, weight },
        });
      }
    }
  }
  // score 0..1 = similarity-weighted mean of "engagement relevance"
  const scores = new Map();
  for (const [id, agg] of out) {
    const norm = agg.weightTotal > 0 ? agg.weightSum / agg.weightTotal : 0;
    // sharpen: square-root curve keeps ordering but lifts mid values
    scores.set(id, { score: norm, via: agg.via });
  }
  return scores;
}

/**
 * Content fallback similarity between two product feature vectors
 * (weighted Jaccard over tags) — used when CF data is too sparse and to
 * blend into the "similar products" slot for new items.
 */
export function contentJaccard(vecA, vecB, idf) {
  const setA = new Set(vecA.tags);
  const setB = new Set(vecB.tags);
  let inter = 0;
  let union = 0;
  for (const t of setA) {
    const w = idf?.get(t) ?? 1;
    union += w;
    if (setB.has(t)) inter += w;
  }
  for (const t of setB) {
    if (!setA.has(t)) union += idf?.get(t) ?? 1;
  }
  return union === 0 ? 0 : inter / union;
}
