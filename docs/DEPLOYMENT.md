# Deployment

## Topologies

### 1. Sandbox / local demo (this repository, zero external services)

```bash
bun install && (cd apps/api && bun install)
cp .env.example .env
bunx prisma db push && bun run db:seed
(cd apps/api && node src/server.js) &   # API :3001
bun run dev                              # web :3000
```

- SQLite at `db/custom.db`; in-memory cache; local images; dev-only password-reset tokens.
- On this hosting platform the API auto-starts via `mini-services/api` (symlink) and the
  database schema is reconciled on boot (`db:push` no-ops once the migration is applied).

### 2. Production (Docker Compose — PostgreSQL + Redis)

```bash
docker compose up -d db redis
# 1. switch prisma/schema.prisma datasource provider "sqlite" → "postgresql"
#    (one line; see docs/DATABASE.md for the migration regeneration command)
docker compose run --rm migrate         # prisma migrate deploy
docker compose run --rm seed            # optional demo data
docker compose up                       # api :3001, web :3000
```

Put your TLS terminator / reverse proxy in front (Caddy/Nginx) — forward
`/api/*` to the `api` service and everything else to `web`, or keep the same
`XTransformPort` gateway convention.

**Production environment checklist**

- [ ] `NODE_ENV=production`
- [ ] `DATABASE_URL=postgresql://…`
- [ ] `NEXT_PUBLIC_SITE_URL=https://your-domain` (canonical/sitemap/OG host)
- [ ] `COOKIE_SECURE=true` (HTTPS)
- [ ] `ALLOW_RESET_TOKEN_IN_RESPONSE=false` — **mandatory**
- [ ] `API_CORS_ORIGINS=https://your-domain`
- [ ] `RECOMMENDER_WEIGHTS` tuned (defaults are principled)
- [ ] Secrets via your secret manager — never committed

## Integration points

### Email / SMTP (password reset + order mail)

The reset flow generates single-use hashed tokens but ships **without a mailer** by
default. Wire a transport where marked in `auth.service.js → requestPasswordPasswordReset`
(the code comments flag the exact spot: `// Production: send email here`). Any
nodemailer-compatible provider works (SES, Postmark, Resend). Until configured, the dev
flag returns the token inline — it MUST be off in production.

### Cloudinary (product image CDN)

`apps/api` exposes `cloudinaryConfigured()` and reads `CLOUDINARY_*` env vars; the admin
product editor documents the upload path. With Cloudinary configured, store
`https://res.cloudinary.com/…` URLs in `ProductImage.url` (the web app accepts full URLs —
add the domain to `next.config.ts` remotePatterns when you switch). Without it, images
serve from `/public/images` — the demo ships 27 AI-generated photos + 165 editorial SVGs,
and `scripts/ensure-svg-placeholders.mjs` guarantees no broken references.

### Redis (distributed cache)

The cache layer (`apps/api/src/config/cache.js`) exposes a Redis-compatible async
interface (`get/set/del/delPrefix/wrap/stats`). In single-instance deployments the
in-memory fallback is correct. For multi-instance API replicas, set `REDIS_URL` and swap
the internals for ioredis at the documented adapter point — method contracts already match.

### Online payments

COD only, deliberately: **no successful online payment is ever simulated without a real
provider**. To add cards/wallets: extend `PAYMENT_METHODS` (shared constants), the
checkout validator, and create the provider integration in the checkout transaction
(persist `Payment(method, status, transactionRef)` exactly as COD does today).

### Analytics (GA4)

Add the measurement ID + script in `src/app/layout.tsx`. Zero third-party scripts ship by
default (good Core Web Vitals baseline); recommendation analytics are first-party
(`RecommendationLog`/`Feedback`) and unaffected.

## Operations

| Task | Command |
|---|---|
| Rebuild CF similarity + popularity | `POST /api/admin/recommendations/rebuild` (admin session) or `cd apps/api && node scripts/rebuild-similarity.js` |
| Re-seed demo data | `bunx prisma migrate reset --force` (runs `prisma/seed.js` via the prisma seed config) |
| Generate missing product images | `node scripts/generate-product-images.mjs` (AI, resumable) |
| Guarantee image fallbacks | `node scripts/ensure-svg-placeholders.mjs` |
| Health probe | `GET /api/health` → `{ status, db, uptime, cache }` |
| Logs | API: structured JSON lines on stdout (LOG_LEVEL). Web: dev.log / server.log |

**Backups**: the demo database is a single file (`db/custom.db`); in production use
`pg_dump` on the `db` service volume.

**Scaling notes**: the API is stateless apart from the cache (swap to Redis) and sessions
(DB-stored) — it horizontally scales behind the proxy. The CF rebuild is O(items²) in
memory by design (62 products ≈ instant; ~10k products need the documented top-N windowing
already in place or an offline job runner).
