# DEVELOPMENT STATUS — Nova Atelier

Live status of the build. Updated after every phase.

## Phase tracker

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: monorepo, packages/shared, apps/api skeleton, env, docker | ✅ Complete |
| 2 | Database: Prisma schema (33 models), migrations, realistic seed | ✅ Complete |
| 3 | Backend modules: auth, catalog, cart, checkout, orders, coupons, reviews, wishlist, interactions, search, admin, seo, blog | ✅ Complete |
| 4 | Hybrid recommendation engine + analytics | ✅ Complete |
| 5 | Frontend storefront (24 routes) | ✅ Complete |
| 6 | Admin dashboard + coupons console + analytics (AOV/RFM/abandoned carts) | ✅ Complete |
| 7 | SEO: metadata, JSON-LD, sitemap, robots, canonicals | ✅ Complete |
| 8 | Automated tests | ✅ Complete — **144/144 passing** (39 engine, 56 API, 20 commerce, 29 web/SEO), ESLint clean, production build green |
| 9 | Documentation + E2E browser verification | ✅ Complete |

## Update round (this release) — verified, not assumed

- **Coupons & promotions** (new): `Coupon`/`CouponRedemption` models + migration
  (`20261219191600_coupons_payment_sim`), `POST /api/coupons/validate` preview,
  transactional redemption inside checkout (usage limit re-checked in-transaction),
  admin CRUD (`/api/admin/coupons`), seeded codes `WELCOME10`/`NOVA20`/`STYLE15`,
  checkout UI coupon input. Discount math is backend-only.
- **Simulated card payment** (new): `SIM_CARD` method — deterministic test cards
  (4242… approved, …0002/…9995 declined), Luhn + expiry validation, HTTP 402 decline
  path creates **no** order and touches **no** stock; approved payments are PAID
  immediately with a `SIM-<last4>-…` reference. Clearly labeled "Simulation" in the UI.
- **Abandoned cart tracking** (new): `GET /api/admin/abandoned-carts` (24h+ idle, value,
  top product), `POST …/sweep` (7+ days → ABANDONED, reversible), cart self-revives to
  ACTIVE on the shopper's return; dashboard shows carts & value at risk; seeded demo carts.
- **Business analytics** (new): AOV KPI on the dashboard (paid revenue ÷ paid orders),
  `GET /api/admin/analytics/business` with order stats + RFM segmentation
  (rank-based quintiles, tie-safe), new `/admin/analytics` page.
- **Bug fixes**: `DELETE /api/cart` with no cart returned 500 (null `cart.items`) — fixed;
  production build failed on `/login|/register|/reset-password` (`useSearchParams`
  prerendering) — fixed with Suspense boundaries; portable SQLite fallback path in
  `config/env.js`; `.env.example` added (was referenced but missing).

## Final verification (performed, not assumed)

- **Test suites**: engine 39/39 · API (supertest) 56/56 · commerce 20/20 · web+SEO 29/29 ·
  `bun run lint` exit 0 · `bun run build` exit 0
- **HTTP smoke (live servers)**: coupon validate (ok / min-subtotal 409 / unknown 404) ·
  declined card → 402 with zero side effects · approved card + `WELCOME10` →
  order total $96.20 with discount + `SIM-4242-…` PAID payment · admin dashboard AOV ·
  abandoned carts report (3 seeded carts, $548 at risk) · RFM segments · coupon usedCount
  incremented
- **Database**: migrations applied via `prisma migrate` (2 migrations), CHECK-constraint
  triggers verified in `sqlite_master`, seed re-run end-to-end

## Environment adaptations (deliberate, documented)

- **SQLite in this sandbox** (no PostgreSQL daemon available here). Money is
  integer cents everywhere → no floats, portable to PostgreSQL via
  `docker-compose.yml` (docs/DATABASE.md documents the provider switch).
- **Web app at repo root** so the platform auto-dev-runner works; the API is a
  separate package at `apps/api`.
- TypeScript on the web app, JavaScript ESM on the API — shared constants/validation
  in `packages/shared`.
- Cloudinary/SMTP/Redis are integration points with clean local fallbacks
  (local images, dev reset tokens behind an env flag, in-memory cache).

## Verified working (smoke-tested via HTTP)

- Auth: register/login/logout/session/reset; rate limits on auth endpoints
- Catalog: filters (brand/color/size/style/price/gender/category/stock),
  sort, pagination; search + suggest
- Cart & guest cart; login merge
- Checkout with atomic stock decrements (oversell-proof), order snapshots,
  COD and SIM_CARD (simulated) payments, coupon redemption
- Coupons: PERCENT/FIXED, min subtotal, expiry, usage limits, caps, admin CRUD
- Reviews: verified-purchase detection, moderation states, rating recompute
- Recommendations: for-you (hybrid + explanations), similar, complete-the-look,
  FBT (co-purchase + CF fallback), trending, new arrivals, recently viewed
- Analytics: AOV, CTR/conversion/coverage/diversity; precision@8 & recall@8 offline eval;
  RFM segmentation; abandoned cart reports
- Admin: dashboard, product/variant/inventory CRUD, order transitions with COD
  payment capture on delivery, coupon management, review moderation, user management
- SEO: metadata on every route, Product/Offer/AggregateRating/Review/
  BreadcrumbList/Organization/WebSite JSON-LD, sitemap.xml, robots.txt, noindex
  on filtered/search/private pages

## Image assets

- 27 AI-generated editorial fashion photographs (hero + 26 products)
- 165 generated editorial SVG placeholders (every product guaranteed ≥1 image,
  brand monograms, category tiles, blog covers)
- DB image rows verified: 0 broken references

## Demo accounts

- `admin@novaatelier.test` / `Admin123!` (ADMIN)
- `sofia@novaatelier.test` / `Demo123!` (streetwear+sporty persona)
- `maya@novaatelier.test` / `Demo123!` (feminine-luxury persona)
- `omar@novaatelier.test` / `Demo123!` (menswear streetwear persona)

## Known limitations

- SIM_CARD payment is a simulation (by instruction: no real gateway, no real money).
  The integration point for a real provider is documented in `docs/DEPLOYMENT.md`.
- Newsletter form is front-end only (no mailing backend).
- Precision@8 on the seed corpus is honest but modest (11-persona demo data).
- Full-text search uses SQLite `contains` — adequate at 62 products; switch to
  PostgreSQL `tsvector`/Meilisearch at catalogue scale.
- Seed includes synthetic recommendation impressions and demo abandoned carts
  so the analytics dashboards are non-empty out of the box (documented in README).
- A/B testing and demand forecasting are NOT implemented — deliberately out of
  scope for this release (documented as future work).
