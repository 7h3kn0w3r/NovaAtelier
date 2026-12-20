# The Hybrid Recommendation Engine

`apps/api/src/modules/recommendations/engine/` — pure JavaScript algorithms, unit-tested
in isolation (`apps/api/tests/engine.test.js`, 39 tests), orchestrated by
`recommendations.service.js`, persisted via `recommendations.repository.js`.

## The fusion

```
FinalScore = 0.40 × ContentScore      (taste profile × catalogue features)
            + 0.30 × CollaborativeScore (item-item CF from weighted interactions)
            + 0.20 × ContextScore       (season/occasion/budget/section/size/stock)
            + 0.10 × PopularityScore    (time-decayed engagement + Bayesian rating)
```

All components normalise to **0–100**. Weights are configurable via the
`RECOMMENDER_WEIGHTS` JSON env var (auto-renormalised to sum 1).

**Weight redistribution (the cold-start rule):** when a component has *no signal* for a
candidate — most commonly collaborative, for fresh users or brand-new products — its weight
is redistributed proportionally across the components that do have signal. Missing data is
never scored as zero relevance:

```
no CF:  score = (0.40·C + 0.20·X + 0.10·P) / 0.70      ≠  0.40·C + 0 + 0.20·X + 0.10·P
```

(Verified by test: `redistribution must not score missing data as zero relevance`.)

## A. Content-based (40%)

- **Product feature vectors** (`features.js`): tags over `cat:`, `style:`, `brand:`,
  `color:`, `material:`, `occasion:`, `season:` + scalars (price bucket, gender).
  An **IDF** weighting over the catalogue makes common categories count less than
  distinctive ones.
- **Taste profile** (`profiles.js`): declared preferences (style quiz, weight 5/tag) blended
  with behavioural interactions — VIEW 1, CLICK 2, WISHLIST_ADD 4, CART_ADD 5, PURCHASE 8,
  negatives subtract — under an exponential **time decay** (τ = 60 days). Negatives clamp
  at zero per tag.
- **Score** (`contentScores`): IDF-weighted cosine between profile and product (70%) +
  price-affinity gaussian around the profile's average price with over-budget penalty (15%)
  + gender-section fit (15%). Missing facets renormalise instead of zeroing.
- Explanations surface the top contributing tag: *"Matches your preferred style (streetwear)"*.

## B. Item-based collaborative filtering (30%)

- Signed user×product matrix from batch-loaded interactions (one query — never per-product).
- **Cosine similarity** between item columns; dislikes contribute genuine negative
  correlation; rescaled from [-1,1] to [0,1].
- **Significance weighting** (Spiliopoulou): similarity is scaled by `min(commonUsers, 3)/3`
  — two items that share a single user are dampened to 1/3 strength, killing the classic
  singleton-pair degeneracy (cosine 1.0 between items one person touched).
- Quality gate: raw cosine > 0.25; noise floor 0.15 after weighting.
- Top-N neighbours per item (default 20, `CF_SIMILARITY_TOP_N`) persisted to
  `ProductSimilarity` by the rebuild job; the API caches the table for
  `CF_REBUILD_INTERVAL_MIN` and auto-heals to in-memory computation when the table is empty.
- A user's score for a candidate = similarity-weighted mean over their positively-engaged
  items; owned/already-engaged items excluded. Explanation: *"Because you liked {item}"*.

## C. Context-aware (20%)

Components (renormalised over applicable ones): season match (meteorological season derived
from the current date; adjacent seasons score 0.45), occasion match, budget fit (over-budget
penalised), gender-section fit (UNISEX always compatible), **size availability** across
in-stock variants. The user-selected shopping context (`?occasion=&budgetMax=` on for-you)
overrides profile values. Never requires sensitive personal data — everything is optional.

## D. Popularity (10%)

- Engagement: Σ interaction-weight × 2^(−Δdays/halfLife) over a 90-day lookback
  (half-life 21 days, both configurable) — recent activity dominates by design.
- Ratings: **Bayesian shrinkage** `(avg·n + 4.0·5)/(n+5)` — never fabricates ratings where
  none exist (unrated products simply miss the 35% rating component).
- 65% engagement + 35% rating, normalised against the catalogue max (floored at 20
  engagement units so a lone product can't score 100).

## E. Ranking pipeline (`hybrid.js` + service)

1. **Hard eligibility** (before any scoring): active products, in-stock (unless explicitly
   included), already-purchased excluded from for-you, optional gender/price bounds.
2. **Fusion** with per-candidate signal availability and redistribution.
3. **MMR diversity re-ranking** (λ = 0.72): `argmax λ·score − (1−λ)·maxSim(selected)` using
   IDF-weighted content Jaccard as the pairwise similarity, plus a **category cap**
   (≤ 40% of a list from one category).
4. **Exploration slots**: cold profiles reserve ~12% of slots (ε-greedy) for new /
   low-exposure products — bounded random attempts with a deterministic fallback
   (a real infinite-loop bug found by the deterministic-RNG unit test, now guarded).
5. **Explanations** only for factors that actually moved the score (≥ 18 contribution);
   new products get an honest "New this season — worth a look" fallback.
6. **Impression logging**: every rendered item writes a `RecommendationLog` row (slot,
   position, score, JSON breakdown, reason, algorithm) and returns its `logId` — the
   attribution key for feedback.

## F. Slot catalogue

| Slot | Source | Notes |
|---|---|---|
| For You | full hybrid | personalised; guest sessions get content+context+popularity with exploration |
| Similar Products | CF neighbours + content Jaccard (0.6/0.4, redistributing) | anchor excluded |
| Complete the Look | content complementarity (0.8) + popularity (0.2) | different category + **shares style/brand/material** with the anchor; ≤1 per category |
| Frequently Bought Together | co-purchase counts from real orders | falls back to CF when < 2 siblings — labelled in `meta.source` |
| Trending Now | popularity | diversity re-ranked |
| New Arrivals | publishedAt recency | |
| Recently Viewed | viewer's own VIEW/CLICK history | no scoring |

## G. Analytics (admin)

- **CTR / conversion / wishlist / add-to-cart**: feedback events over logged impressions,
  overall and per-slot.
- **Catalogue coverage**: distinct products recommended ÷ active products.
- **List diversity**: mean pairwise content-Jaccard inside for-you lists (lower = broader).
- **Precision@8 / Recall@8** (`?evaluate=true`): **temporal split** — interactions before
  the cutoff train the model, wishlist/cart/purchase events after it are ground truth;
  the full hybrid pipeline re-runs per user on train-only data. Honest offline numbers.
- Rebuild job: `POST /api/admin/recommendations/rebuild` recomputes the similarity table +
  popularity scores in one batch pass (seed runs it too).

## Cold-start matrix

| Scenario | Behaviour |
|---|---|
| New user, no quiz | context + popularity + exploration slots; CF weight redistributed |
| New user, with quiz | strong content signal immediately (weights: 40/0/20/10 → renormalised) |
| Guest with views | session-keyed content profile + popularity |
| New product (no interactions) | CF unavailable → weight redistributes to content/context; new-arrivals slot surfaces it; exploration can pick it |
| Sparse interactions | significance weighting prevents noise from masquerading as similarity |
| Out of stock | hard-filtered from every slot (unless explicitly included) |
| Over-budget / wrong section | context penalises (never silently hides) |

## Tuning knobs (env)

`RECOMMENDER_WEIGHTS` · `CF_SIMILARITY_TOP_N` · `CF_REBUILD_INTERVAL_MIN` ·
`POPULARITY_HALF_LIFE_DAYS` · `ENGAGEMENT_LOOKBACK_DAYS` · `CACHE_TTL_SECONDS`.
Code-level: `DIVERSITY_LAMBDA`, `CATEGORY_CAP_RATIO`, `EXPLORATION_RATIO`,
`QUIZ_TAG_WEIGHT`, profile decay τ — all in `packages/shared/constants.js` and the
engine modules, chosen for principled defaults and safe to adjust.
