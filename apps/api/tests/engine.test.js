/**
 * Recommendation engine — unit tests (pure algorithm layer).
 * Run: cd apps/api && bun run test
 */
import { describe, it } from 'node:test';
import { expect } from './helpers/expect.mjs';
import {
  buildInteractionMatrix, cosineSimilarityDetailed, rescale, significanceWeight,
  computeItemNeighbourhoods, cfUserScores, contentJaccard,
} from '../src/modules/recommendations/engine/collaborative.js';
import {
  buildTasteProfile, contentScores,
} from '../src/modules/recommendations/engine/profiles.js';
import {
  buildCatalogIndex, productFeatureVector, priceBucket, bucketProximity,
} from '../src/modules/recommendations/engine/features.js';
import { contextScore, seasonForDate } from '../src/modules/recommendations/engine/context.js';
import { engagementScores, bayesianRating, popularityScores } from '../src/modules/recommendations/engine/popularity.js';
import {
  fuseScores, isEligible, diversityRerank, buildExplanation, pickExplorationSlots, listDiversity,
} from '../src/modules/recommendations/engine/hybrid.js';

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);

/* ============================ collaborative ============================ */

describe('cosine similarity (signed)', () => {
  it('returns 1 for identical vectors', () => {
    const a = new Map([['u1', 2], ['u2', 3]]);
    const b = new Map([['u1', 2], ['u2', 3]]);
    expect(cosineSimilarityDetailed(a, b).cos).toBeCloseTo(1, 6);
  });

  it('returns 0 for disjoint vectors', () => {
    const a = new Map([['u1', 2]]);
    const b = new Map([['u2', 3]]);
    expect(cosineSimilarityDetailed(a, b).cos).toBe(0);
  });

  it('counts common users', () => {
    const a = new Map([['u1', 1], ['u2', 1], ['u3', 1]]);
    const b = new Map([['u1', 1], ['u2', 1], ['u4', 1]]);
    expect(cosineSimilarityDetailed(a, b).commonUsers).toBe(2);
  });

  it('handles negative correlation (dislikes)', () => {
    const a = new Map([['u1', 5], ['u2', 5]]);
    const b = new Map([['u1', -5], ['u2', -5]]);
    expect(cosineSimilarityDetailed(a, b).cos).toBeCloseTo(-1, 6);
  });
});

describe('significance weighting', () => {
  it('dampens thin evidence', () => {
    expect(significanceWeight(1, 3)).toBeCloseTo(1 / 3, 4);
    expect(significanceWeight(3, 3)).toBe(1);
    expect(significanceWeight(9, 3)).toBe(1); // capped
  });
});

describe('item neighbourhoods', () => {
  it('discovers co-engagement structure', () => {
    // streetwear cluster: u1/u2 co-engage items A,B,C; u3 alone on D
    const interactions = [
      { userId: 'u1', productId: 'A', weight: 8 },
      { userId: 'u1', productId: 'B', weight: 5 },
      { userId: 'u1', productId: 'C', weight: 4 },
      { userId: 'u2', productId: 'A', weight: 5 },
      { userId: 'u2', productId: 'B', weight: 8 },
      { userId: 'u2', productId: 'C', weight: 2 },
      { userId: 'u3', productId: 'D', weight: 8 },
    ];
    const matrix = buildInteractionMatrix(interactions);
    const neighbours = computeItemNeighbourhoods(matrix, 10);
    const aNeighbours = neighbours.get('A').map((n) => n.id);
    expect(aNeighbours).toContain('B');
    expect(aNeighbours).toContain('C');
    // D has no co-occurrence — no neighbours
    expect(neighbours.get('D')).toHaveLength(0);
  });

  it('never returns singleton-only pairs at full strength', () => {
    // two items only ever touched by the SAME single user → similarity 1.0
    // must be dampened below 0.5 (the "uncorrelated" mark)
    const interactions = [
      { userId: 'solo', productId: 'X', weight: 5 },
      { userId: 'solo', productId: 'Y', weight: 5 },
    ];
    const matrix = buildInteractionMatrix(interactions);
    const neighbours = computeItemNeighbourhoods(matrix, 10);
    // either absent (filtered) or dampened below the noise floor
    const y = neighbours.get('X')?.[0];
    expect(y === undefined || y.similarity < 0.5).toBe(true);
  });
});

describe('cfUserScores', () => {
  it('recommends neighbours of engaged items, excluding owned', () => {
    const interactions = [
      { userId: 'u1', productId: 'A', weight: 8 },
      { userId: 'u1', productId: 'B', weight: 5 },
      { userId: 'u2', productId: 'A', weight: 5 },
      { userId: 'u2', productId: 'B', weight: 8 },
      { userId: 'u2', productId: 'C', weight: 6 },
    ];
    const matrix = buildInteractionMatrix(interactions);
    const neighbourhood = computeItemNeighbourhoods(matrix, 10);
    // u1 owns A; B is still an engaged-but-not-owned signal source
    const scores = cfUserScores(matrix.users.get('u1'), neighbourhood, new Set(['A']));
    expect(scores.has('C')).toBe(true);
    expect(scores.has('A')).toBe(false); // owned
    expect(scores.get('C').score).toBeGreaterThan(0);
  });

  it('returns empty for users without positive interactions', () => {
    const row = new Map([['A', -5]]);
    const scores = cfUserScores(row, new Map([['A', []]]));
    expect(scores.size).toBe(0);
  });
});

/* ============================== content ================================ */

describe('feature vectors & catalog index', () => {
  const product = (id, price, cats, styles, brand, colors) => ({
    id, price, genderTarget: 'UNISEX',
    productCategories: cats.map((c) => ({ category: { id: c } })),
    productStyles: styles.map((s) => ({ style: { id: s } })),
    brandId: brand,
    variants: colors.map((c) => ({ color: c })),
    material: 'Cotton', season: 'ALL', occasion: 'EVERYDAY',
  });

  it('builds tags for all facets', () => {
    const vec = productFeatureVector(product('p1', 9000, ['c1'], ['s1'], 'b1', ['black']));
    expect(vec.tags).toContain('cat:c1');
    expect(vec.tags).toContain('style:s1');
    expect(vec.tags).toContain('brand:b1');
    expect(vec.tags).toContain('color:black');
    expect(vec.bucket).toBe('mid');
  });

  it('IDF downweights ubiquitous tags', () => {
    const products = [
      product('p1', 9000, ['common'], ['x'], 'b', ['black']),
      product('p2', 9000, ['common'], ['y'], 'b', ['white']),
      product('p3', 9000, ['rare'], ['y'], 'b', ['white']),
    ];
    const index = buildCatalogIndex(products);
    expect(index.idf.get('cat:common')).toBeLessThan(index.idf.get('cat:rare'));
  });

  it('price buckets and proximity', () => {
    expect(priceBucket(2000)).toBe('budget');
    expect(priceBucket(15000)).toBe('premium');
    expect(priceBucket(90000)).toBe('luxury');
    expect(bucketProximity('budget', 'budget')).toBe(1);
    expect(bucketProximity('budget', 'mid')).toBe(0.5);
    expect(bucketProximity('budget', 'luxury')).toBe(0);
  });
});

describe('taste profile & content scores', () => {
  const catProduct = (id, price, cats, styles, brand, colors) => ({
    id, price, genderTarget: 'UNISEX',
    productCategories: cats.map((c) => ({ category: { id: c } })),
    productStyles: styles.map((s) => ({ style: { id: s } })),
    brandId: brand,
    variants: colors.map((c) => ({ color: c })),
    material: 'Cotton', season: 'ALL', occasion: 'EVERYDAY',
  });

  it('blends quiz preferences and behavioural signals', () => {
    const profile = buildTasteProfile({
      interactions: [
        { productId: 'p1', eventType: 'VIEW', createdAt: daysAgo(2), productFeatureTags: ['style:streetwear'], productPrice: 9000 },
        { productId: 'p1', eventType: 'PURCHASE', createdAt: daysAgo(1), productFeatureTags: ['style:streetwear'], productPrice: 9000 },
        { productId: 'p2', eventType: 'DISLIKE', createdAt: daysAgo(1), productFeatureTags: ['style:formal'], productPrice: 40000 },
      ],
      preferences: {
        styles: [{ styleId: 'minimalist' }],
        preferredColors: '["black"]',
        preferredOccasions: '[]',
        preferredSeasons: '[]',
        budgetMin: 3000, budgetMax: 20000,
        gender: 'MEN',
        sizes: [{ value: 'M' }],
      },
    });
    // purchase (8) + view (1) on streetwear
    expect(profile.tagWeights.get('style:streetwear')).toBeGreaterThan(8);
    // quiz weight present
    expect(profile.tagWeights.get('style:minimalist')).toBeGreaterThanOrEqual(5);
    // dislike clamps at 0, never negative
    expect(profile.tagWeights.get('style:formal')).toBe(0);
    expect(profile.gender).toBe('MEN');
    expect(profile.hasQuiz && profile.hasBehaviour).toBe(true);
  });

  it('ranks aesthetic matches above strangers', () => {
    const candidates = [
      catProduct('match', 9000, ['cat1'], ['street'], 'brandA', ['black']),
      catProduct('partial', 9000, ['cat2'], ['street'], 'brandB', ['white']),
      catProduct('stranger', 90000, ['cat9'], ['formal'], 'brandZ', ['pink']),
    ];
    const index = buildCatalogIndex(candidates);
    const profile = buildTasteProfile({
      interactions: [
        { productId: 'x', eventType: 'PURCHASE', createdAt: daysAgo(1), productFeatureTags: ['style:street', 'cat:cat1', 'brand:brandA', 'color:black'], productPrice: 9000 },
      ],
    });
    const scores = contentScores(profile, candidates, index);
    expect(scores.get('match').score).toBeGreaterThan(scores.get('partial').score);
    expect(scores.get('partial').score).toBeGreaterThan(scores.get('stranger').score);
    expect(scores.get('match').topTag).toBeTruthy();
  });

  it('cold profile yields no content scores', () => {
    const candidates = [catProduct('p', 9000, ['c'], ['s'], 'b', ['black'])];
    const index = buildCatalogIndex(candidates);
    const profile = buildTasteProfile({ interactions: [], preferences: null });
    expect(contentScores(profile, candidates, index).size).toBe(0);
  });
});

/* ============================== context ================================ */

describe('context scoring', () => {
  const product = {
    season: 'FALL', occasion: 'EVENING', genderTarget: 'WOMEN', price: 15000,
    variants: [{ size: 'S', color: 'black', stock: 4 }, { size: 'M', color: 'black', stock: 0 }],
  };

  it('scores season, occasion, budget, gender and size', () => {
    const { score, factors } = contextScore(product, {
      season: 'FALL', occasion: 'EVENING', budgetMin: 5000, budgetMax: 20000,
      gender: 'WOMEN', sizes: new Set(['S']),
    });
    expect(score).toBeGreaterThan(85);
    expect(factors).toContain('in season for fall');
    expect(factors).toContain('within your budget');
    expect(factors).toContain('available in your size');
  });

  it('renormalises when context is sparse (missing ≠ zero)', () => {
    const dense = contextScore(product, { season: 'FALL', occasion: 'EVENING', budgetMax: 20000, gender: 'WOMEN', sizes: new Set(['S']) });
    const sparse = contextScore(product, { season: 'WINTER' });
    // only one adverse signal applies — must not collapse to near-zero
    expect(sparse.score).toBeGreaterThan(10);
    expect(dense.score).toBeGreaterThan(sparse.score);
  });

  it('penalises over-budget products', () => {
    const inBudget = contextScore({ ...product, price: 12000 }, { budgetMax: 20000 });
    const overBudget = contextScore({ ...product, price: 90000 }, { budgetMax: 20000 });
    expect(inBudget.score).toBeGreaterThan(overBudget.score);
  });

  it('derives a season from a date', () => {
    expect(seasonForDate(new Date('2026-11-05'))).toBe('FALL');
    expect(seasonForDate(new Date('2026-01-05'))).toBe('WINTER');
    expect(seasonForDate(new Date('2026-07-05'))).toBe('SUMMER');
  });
});

/* ============================= popularity ============================== */

describe('popularity with time decay', () => {
  it('recent engagement outweighs old engagement', () => {
    const engagement = engagementScores([
      { productId: 'fresh', weight: 4, createdAt: daysAgo(1) },
      { productId: 'stale', weight: 8, createdAt: daysAgo(120) },
    ], 21, 180);
    expect(engagement.get('fresh')).toBeGreaterThan(engagement.get('stale'));
  });

  it('ignores events beyond the lookback window', () => {
    const engagement = engagementScores([
      { productId: 'old', weight: 100, createdAt: daysAgo(400) },
    ], 21, 90);
    expect(engagement.get('old')).toBeUndefined();
  });

  it('Bayesian rating shrinks toward the prior with few reviews', () => {
    const shrunk = bayesianRating(5, 1);           // one 5★ review
    const confident = bayesianRating(5, 50);       // fifty 5★ reviews
    expect(shrunk).toBeLessThan(confident);
    expect(shrunk).toBeGreaterThan(4);
    expect(bayesianRating(0, 0)).toBeNull();
  });

  it('popularity scores live in 0-100', () => {
    const products = [
      { id: 'hot', ratingAvg: 4.8, ratingCount: 10 },
      { id: 'cold', ratingAvg: 0, ratingCount: 0 },
    ];
    const engagement = new Map([['hot', 80], ['cold', 0]]);
    const scores = popularityScores(products, engagement);
    expect(scores.get('hot').score).toBeLessThanOrEqual(100);
    expect(scores.get('hot').score).toBeGreaterThan(scores.get('cold').score);
    expect(scores.get('cold').score).toBeGreaterThanOrEqual(0);
  });
});

/* =============================== hybrid ================================ */

describe('hybrid fusion', () => {
  const weights = { content: 0.4, collaborative: 0.3, context: 0.2, popularity: 0.1 };

  it('computes the weighted sum', () => {
    const { score, usedSignals } = fuseScores(
      { content: 80, collaborative: 60, context: 60, popularity: 40 },
      weights,
    );
    expect(score).toBeCloseTo(0.4 * 80 + 0.3 * 60 + 0.2 * 60 + 0.1 * 40, 4);
    expect(usedSignals).toHaveLength(4);
  });

  it('redistributes missing signal weights (cold start: no CF)', () => {
    const { score, usedSignals } = fuseScores(
      { content: 70, context: 50, popularity: 30 }, // collaborative undefined
      weights,
    );
    // available weight = 0.4 + 0.2 + 0.1 = 0.7
    expect(score).toBeCloseTo((0.4 * 70 + 0.2 * 50 + 0.1 * 30) / 0.7, 4);
    expect(usedSignals).not.toContain('collaborative');
  });

  it('redistribution must not score missing data as zero relevance', () => {
    const noCf = fuseScores({ content: 70, context: 50, popularity: 30 }, weights);
    const zeroCf = fuseScores({ content: 70, collaborative: 0, context: 50, popularity: 30 }, weights);
    // explicitly-zero CF (genuinely disliked pattern) ranks LOWER than absent CF
    expect(noCf.score).toBeGreaterThan(zeroCf.score);
  });

  it('clamps to 0-100', () => {
    expect(fuseScores({ content: 400, collaborative: 400, context: 400, popularity: 400 }, weights).score).toBe(100);
  });
});

describe('hard eligibility', () => {
  const candidate = { id: 'p', isActive: true, inStock: true, genderTarget: 'WOMEN', price: 100 };

  it('filters out-of-stock unless explicitly included', () => {
    expect(isEligible({ ...candidate, inStock: false }, {})).toBe(false);
    expect(isEligible({ ...candidate, inStock: false }, { includeOutOfStock: true })).toBe(true);
  });
  it('filters inactive products and excluded ids', () => {
    expect(isEligible({ ...candidate, isActive: false }, {})).toBe(false);
    expect(isEligible(candidate, { excludeIds: new Set(['p']) })).toBe(false);
  });
  it('enforces strict gender and price bounds', () => {
    expect(isEligible(candidate, { gender: 'MEN', genderStrict: true })).toBe(false);
    expect(isEligible(candidate, { gender: 'WOMEN', genderStrict: true })).toBe(true);
    expect(isEligible(candidate, { maxPrice: 50 })).toBe(false);
    expect(isEligible(candidate, { minPrice: 200 })).toBe(false);
  });
});

describe('MMR diversity re-ranking', () => {
  const item = (id, score, categoryId) => ({ id, finalScore: score, categoryId });

  it('balances relevance against redundancy', () => {
    const ranked = [item('a1', 90, 'catA'), item('a2', 85, 'catA'), item('a3', 80, 'catA'), item('b1', 70, 'catB'), item('b2', 65, 'catB')];
    // a1 & a2 identical; a3 same category; category cap 0.4 with limit 5 → max 2 per category
    const result = diversityRerank(ranked, () => 0, { lambda: 1, categoryCap: 0.4, limit: 5 });
    const catA = result.filter((r) => r.categoryId === 'catA').length;
    expect(catA).toBeLessThanOrEqual(2); // Math.ceil(0.4*5)
  });

  it('penalises near-duplicates', () => {
    const ranked = [item('a1', 90, 'catA'), item('a2', 88, 'catA'), item('b1', 80, 'catB'), item('c1', 70, 'catC')];
    const similar = (x, y) => (x.id[0] === y.id[0] ? 0.95 : 0.05);
    const result = diversityRerank(ranked, similar, { lambda: 0.5, categoryCap: 0.9, limit: 3 });
    expect(result[0].id).toBe('a1');
    // second pick should not be a2 (near-duplicate) despite its higher score
    expect(result[1].id).not.toBe('a2');
  });

  it('measures list diversity', () => {
    const diverse = [item('a', 1, 'x'), item('b', 1, 'y'), item('c', 1, 'z')];
    const same = [item('a', 1, 'x'), item('b', 1, 'x'), item('c', 1, 'x')];
    expect(listDiversity(diverse, () => 0.1)).toBeCloseTo(0.1, 4);
    expect(listDiversity(same, () => 0.9)).toBeCloseTo(0.9, 4);
    expect(listDiversity([item('a', 1, 'x')], () => 0.5)).toBeNull();
  });
});

describe('explanations', () => {
  it('only mentions factors that actually contributed', () => {
    const reason = buildExplanation({
      contributions: { content: 35, collaborative: 25, context: 5, popularity: 2 },
      topTagLabel: 'your preferred style (streetwear)',
      viaProductName: 'Boxy Graphic Hoodie',
      contextFactors: [],
      trendWeight: 0.05,
    });
    expect(reason).toContain('streetwear');
    expect(reason).toContain('Boxy Graphic Hoodie');
    expect(reason).not.toContain('Popular');
  });

  it('returns null when nothing meaningful contributed', () => {
    expect(buildExplanation({ contributions: { content: 2 }, topTagLabel: 'x', contextFactors: [], trendWeight: 0 })).toBeNull();
  });

  it('flags new products for cold start fallback', () => {
    expect(buildExplanation({ contributions: {}, isNew: true })).toContain('New this season');
  });
});

describe('exploration slots (epsilon-greedy)', () => {
  it('picks low-exposure or new products for discovery', () => {
    const candidates = [
      { id: 'established', popularityScore: 90, isNew: false },
      { id: 'fresh1', popularityScore: 2, isNew: true },
      { id: 'fresh2', popularityScore: 5, isNew: false },
    ];
    const picked = pickExplorationSlots(candidates, 2, () => 0.42);
    expect(picked).toHaveLength(2);
    expect(picked.some((p) => p.id === 'established')).toBe(false);
  });
});

/* ============================ content jaccard =========================== */

describe('content jaccard (weighted overlap)', () => {
  it('scores shared tags against the union', () => {
    const a = { tags: ['cat:1', 'style:2'] };
    const b = { tags: ['cat:1'] };
    expect(contentJaccard(a, b)).toBeCloseTo(1 / 2, 4);
    expect(contentJaccard(a, { tags: ['cat:9'] })).toBe(0);
    expect(contentJaccard(a, a)).toBeCloseTo(1, 4);
  });

  it('weights overlap by IDF when provided', () => {
    const idf = new Map([['cat:1', 3], ['style:2', 1]]);
    const a = { tags: ['cat:1', 'style:2'] };
    const b = { tags: ['cat:1'] };
    expect(contentJaccard(a, b, idf)).toBeCloseTo(3 / 4, 4);
  });
});
