# Architecture

## System overview

Nova Atelier is a **modular monolith** split across two deployables plus one shared package:

```
┌─────────────────────────────┐        ┌──────────────────────────────────┐
│  Web (Next.js 16, root)     │  HTTP  │  API (Express, apps/api)         │
│  React Server Components    │ ─────► │  modular monolith: 14 modules    │
│  + client islands           │  REST  │  routes → controller → service  │
│  Tailwind 4 + shadcn/ui     │        │                → repository     │
└─────────────────────────────┘        └──────────────┬───────────────────┘
        │                                              │
        │  @shared (packages/shared)                   │ Prisma Client
        │  constants + Zod validation                  ▼
        │                                     ┌────────────────┐
        ▼                                     │ PostgreSQL     │
┌─────────────────────────────┐              │ (SQLite in the │
│ Caddy gateway (:81)         │              │  sandbox demo) │
│ /            → :3000 web    │              └────────────────┘
│ /api?XTP=3001 → :3001 api   │
└─────────────────────────────┘
```

### Deliberate environment adaptations

1. **Web app at repository root.** The hosting platform auto-runs `bun run dev` at the root
   and pipes logs to `dev.log`. The web app therefore lives at the root while remaining a
   fully separate deployable (`next.config.ts`, own route tree). In the docker-compose
   production topology it maps to the `web` service.
2. **API auto-start.** `mini-services/api` is a symlink to `apps/api`; the platform's
   dev runner starts every `mini-services/*` package with a `dev` script, so the API boots
   with the sandbox (survives restarts).
3. **Client→API traffic** goes through the gateway as `/api/...?XTransformPort=3001`
   (same-origin — cookies just work). **Server→API** traffic (RSC) calls
   `http://localhost:3001` directly with the browser's cookie header forwarded.

### Data flow principles

- The web app **never touches the database**. Every byte of storefront data flows through
  the REST API (`src/lib/api.ts` for RSC, `src/lib/api-client.ts` for the browser).
- Server components fetch with cookie forwarding and `next.revalidate` caching
  (60s catalog, 300s product, no-store for personalised/cart/account data).
- Prices are **always recomputed server-side**: cart totals and checkout re-read live
  prices; order items snapshot name/SKU/price at purchase.
- Interaction tracking (`VIEW`/`CLICK`) is fire-and-forget from the browser; commerce
  events (`CART_ADD`, `PURCHASE`, `WISHLIST_ADD`) are recorded **server-side** by the API
  as side effects — the single source of behavioural truth.

## Backend module anatomy

Every module under `apps/api/src/modules/<domain>/` follows the same split:

| File | Responsibility |
|---|---|
| `<domain>.routes.js` | Express router, HTTP verbs, middleware chain (validation → auth → handler) |
| `<domain>.controller.js` | HTTP concerns: parse, respond envelopes `{ success, data, meta }` |
| `<domain>.service.js` | Business rules, transactions, orchestration |
| `<domain>.repository.js` | Prisma queries only — no HTTP concepts |

Modules: `auth`, `users`, `products`, `categories`, `brands`, `cart`, `orders`, `reviews`,
`wishlist`, `interactions`, `recommendations` (+ `engine/` subpackage), `search`, `admin`,
`seo`, `blog`. `server.js` only wires middleware and mounts routers — no domain logic.

### Cross-cutting middleware (in order)

1. `securityHeaders` — nosniff, frame-deny, referrer policy, permissions policy, HSTS (https)
2. `cors` — first-party origins + credentials (for direct dev access; gateway path is same-origin)
3. `express.json` (1 MB limit) → `cookieParser`
4. guest identity cookie (`na_guest`) — anonymous personalisation
5. `globalLimiter` (rate limit backstop)
6. `ensureCsrfCookie` — issues the double-submit token
7. `resolveAuth` — attaches `req.user` from the opaque session (sha256-stored tokens)
8. `csrfGuard` — mutating verbs require token match **or** the first-party `X-NA-Client`
   header (unforgeable cross-site by browsers without CORS preflight)
9. `notFoundHandler` / `errorHandler` — JSON errors, no stack traces, Prisma error mapping

### Checkout transaction (oversell-proof)

```
POST /api/orders/checkout
  → load cart (live prices)
  → pre-validate stock (fast fail)
  → prisma.$transaction:
       for each line: UPDATE ProductVariant
                      SET stock = stock - qty
                      WHERE id = ? AND stock >= qty      ← atomic guard
       create Order + OrderItems (snapshots) + Payment (COD/PENDING)
       mark Cart CONVERTED, clear items
  → record PURCHASE interactions (post-commit, non-fatal)
```

Zero rows affected on the conditional decrement ⇒ rollback ⇒ 409 to the client. Works
identically on SQLite (serialized writes) and PostgreSQL (row-level atomicity). Cancellation
restores stock inside the same transaction style.

## Frontend architecture

- **RSC-first**: catalog, PDP, brand/blog pages, account/admin shells render on the server
  with data from the API. Client components only where interaction demands it
  (gallery, variant picker, filters toolbar, cart/checkout, quiz, admin CRUD).
- **Session context** (`StoreSessionProvider`) holds user, cart badge and wishlist ids —
  hydrated once on mount via `/auth/me`, `/cart`, `/wishlist/ids`.
- **Design system**: Playfair Display (display serif) + Inter, warm paper/ink palette with a
  burnt-sienna accent, hairline borders, uppercase micro-labels — an editorial fashion
  aesthetic rather than a dashboard one. `label-micro`, `font-display`, `container-page`
  utilities in `globals.css`.
- **Recommendation surface**: `RecommendationRail` renders any slot's items with reason
  captions and `logId` attribution; cards fire CLICK feedback before navigation.

## Security posture

- bcrypt (10 rounds) password hashing; opaque sessions stored sha256-hashed, 7-day rolling
  expiry, invalidated globally on password reset.
- Roles enforced in middleware on EVERY admin request — frontend checks are cosmetic.
- Account-scoping in every user-owned query (orders, addresses, wishlist) — cross-user reads
  return 404, not 403 (no existence leaks).
- Zod validation on every mutating endpoint (shared schemas).
- Rate limits: 20 auth requests / 15 min, 600 global / 15 min (configurable).
- `robots.txt` is a crawl directive only — private areas are protected by auth, not by
  obscurity. Checkout re-validates prices and stock server-side.
- No stack traces, Prisma internals or validation dumps reach clients (`errorHandler`).
- `.env.example` documents every variable; secrets are never committed.
