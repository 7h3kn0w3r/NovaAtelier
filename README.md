# Nova Atelier — Fashion E-Commerce Platform with a Hybrid Recommendation Engine

A complete, production-oriented fashion store for **men's, women's and unisex** wardrobes —
catalogue, search, cart, transactional checkout, coupons, reviews, wishlist, admin console,
business analytics (AOV, RFM, abandoned carts), editorial blog — powered by a
**hybrid recommendation system** (content-based + item-based collaborative
filtering + context-aware + time-decayed popularity) with explainable results and honest
analytics.

**Payments**: Cash on Delivery plus a clearly-labeled **simulated online card payment**
(`SIM_CARD`). The simulation models a real gateway (Luhn check, expiry validation,
deterministic test cards for approval/decline) but connects to no real processor, moves no
real money and never persists card numbers or CVCs — only the last four digits inside the
transaction reference.

> **Live demo accounts** (seeded):
> `admin@novaatelier.test` / `Admin123!` · `sofia@novaatelier.test` / `Demo123!` (streetwear persona) ·
> `maya@novaatelier.test` / `Demo123!` (feminine-luxury persona) · `omar@novaatelier.test` / `Demo123!`
>
> **Seeded coupons**: `WELCOME10` (10%, min $50) · `NOVA20` ($20 off $120+) · `STYLE15` (15%, capped at $30)
>
> **Simulated gateway test cards**: `4242 4242 4242 4242` approved ·
> `4000 0000 0000 0002` declined · `4000 0000 0000 9995` insufficient funds

---

## Stack

| Layer | Technology |
|---|---|
| Web app | Next.js 16 (App Router, RSC-first), TypeScript, Tailwind CSS 4, shadcn/ui |
| API | Node.js + Express 4, JavaScript ES modules, modular monolith |
| Database | PostgreSQL via Prisma (production) · SQLite via Prisma (this sandbox/demo) |
| Cache | Redis-compatible interface with automatic in-memory fallback |
| Validation | Zod (shared schemas in `packages/shared`) |
| Auth | bcrypt password hashing, opaque server-side sessions, HTTP-only cookies, CSRF double-submit, rate limiting |
| Tests | 144 automated tests — engine unit tests, API integration (supertest), commerce suite (coupons/payment simulation/abandoned carts/RFM), web/SEO integration |

## Repository layout

```
├── src/                     # Next.js web app (root = platform requirement; maps to apps/web)
│   ├── app/                 # 22 routes: storefront, account, admin, blog, sitemap, robots
│   ├── components/          # store / catalog / pdp / admin component families
│   └── lib/                 # server & client API clients, site config
├── apps/api/                # Express REST API (JavaScript ESM)
│   └── src/modules/         # auth, users, products, categories, brands, cart, orders,
│                            # reviews, wishlist, interactions, recommendations (engine/),
│                            # search, admin, seo, blog — each with routes/service/repository
├── packages/shared/         # constants + Zod validation shared by web & API
├── prisma/                  # schema.prisma (31 models), migrations/, seed.js + seed-data.js
├── scripts/                 # image generation, SVG placeholder generator
├── tests/                   # web integration (SEO, rendering, status codes)
├── docker-compose.yml       # PostgreSQL + Redis + API + Web production topology
└── docs/                    # ARCHITECTURE / DATABASE / API / RECOMMENDATION_ENGINE / SEO / DEPLOYMENT
```

## Quick start (this repository, SQLite demo mode)

```bash
bun install                 # web app + root tooling
cd apps/api && bun install  # API dependencies
cd ..

cp .env.example .env        # defaults work out of the box for the demo

bunx prisma db push         # create the schema (or: bunx prisma migrate deploy)
bun run db:seed             # seed 62 products, 12 users, coupons, interactions, orders, reviews

# terminal 1 — API on :3001
cd apps/api && node src/server.js

# terminal 2 — web on :3000
bun run dev
```

Open <http://localhost:3000>. In a plain standalone setup (no gateway) the browser client
calls `/api/*` on the same origin — run the included Caddy gateway (`caddy run`) or point a
reverse proxy at ports 3000/3001 as in `docker-compose.yml`. Server components always call
`http://localhost:3001` directly (`API_INTERNAL_URL`).

## Tests

```bash
bun run test:engine     # 39 engine unit tests (content/CF/context/popularity/hybrid/diversity)
bun run test:api        # 56 API integration tests + 20 commerce tests
                         #   (auth, catalog, cart, checkout, coupons, simulated payments,
                         #    abandoned carts, RFM/AOV analytics, reviews, recs, SEO)
bun run test:web        # 29 web + SEO integration tests (metadata, JSON-LD, sitemap, robots, links)
bun run test            # everything (servers must be running for test:web)
```

> Note: `apps/api` ships with `vitest.config.js` and the vitest dependency for standard
> environments; in **this sandbox** vitest's worker pool hangs at startup, so the suites run
> on Node's built-in test runner (`node --test`) with an assertion shim — identical
> assertions, zero flakiness. See `DEVELOPMENT_STATUS.md`.

## Production topology (PostgreSQL)

```bash
docker compose up -d db redis
# switch prisma/schema.prisma provider to postgresql (one line — docs/DATABASE.md)
docker compose run --rm migrate
docker compose run --rm seed
docker compose up
```

## Environment variables

See [`.env.example`](./.env.example) — every variable is documented inline. Highlights:
`DATABASE_URL`, `NEXT_PUBLIC_SITE_URL`, `RECOMMENDER_WEIGHTS` (JSON hybrid weights),
`CF_SIMILARITY_TOP_N`, `POPULARITY_HALF_LIFE_DAYS`, `ALLOW_RESET_TOKEN_IN_RESPONSE`
(dev-only reset tokens; **must be false in production**), `CLOUDINARY_*` (optional image CDN),
`REDIS_URL` (optional).

## Demo data (honest notes)

- The seed includes **synthetic recommendation impressions/feedback** and **demo abandoned
  carts** so the analytics dashboards are non-empty on first run. Live traffic mixes in
  naturally afterwards.
- Online card payment is a **simulation** by design: a real gateway integration point is
  documented in `docs/DEPLOYMENT.md`; COD is the real payment method.
- 26 products carry AI-generated editorial photography; the rest use generated editorial SVG
  placeholders. **No broken image URLs anywhere** (verified by script + tests).

## Documentation

| Doc | Contents |
|---|---|
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | System design, module boundaries, data flows |
| [`docs/DATABASE.md`](./docs/DATABASE.md) | Schema, constraints, PostgreSQL migration path |
| [`docs/API.md`](./docs/API.md) | Every REST endpoint with payloads |
| [`docs/RECOMMENDATION_ENGINE.md`](./docs/RECOMMENDATION_ENGINE.md) | Algorithms, weights, metrics, tuning |
| [`docs/SEO.md`](./docs/SEO.md) | Metadata, JSON-LD, sitemaps, canonical policy, Search Console |
| [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) | Environments, Docker, integrations (SMTP/Cloudinary/Redis/GA4) |
