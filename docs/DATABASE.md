# Database

Prisma ORM over a **PostgreSQL-designed schema** (31 models). The sandbox/demo runs the same
schema on **SQLite** with a fully documented provider switch; `docker-compose.yml` provisions
the PostgreSQL topology.

## Design decisions

| Decision | Rationale |
|---|---|
| **Money as `Int` cents** everywhere | No floating-point arithmetic in financial values — ever. Integer minor units are portable across SQLite/PostgreSQL and immune to decimal rounding bugs. `formatPrice()` renders for humans. |
| Enum-like columns as `String` | SQLite doesn't support Prisma enums. Application-level enums live in `packages/shared/constants.js` and are enforced by Zod; CHECK constraints are added in the migration SQL. |
| Order items **snapshot** name/slug/SKU/price | Orders stay historically accurate when catalogue prices change (verified by test: `keeps historical order items accurate after a price change`). |
| Soft deletes for products with order history | `DELETE /admin/products/:id` deactivates instead of deleting when OrderItems reference it. |
| Interaction rows are raw events | The engine aggregates in memory from batch queries — no per-product query loops. |
| Sessions & reset tokens stored hashed | A database leak does not yield usable session or reset tokens. |

## Entity map (31 models)

```
Users & identity
  User ─┬─ UserProfile (1:1, optional)
        ├─ UserPreference (1:1) ──┬─ UserPreferenceStyle (M2M → Style)
        │                         ├─ UserPreferenceBrand (M2M → Brand)
        │                         └─ UserPreferenceCategory (M2M → Category)
        ├─ UserSize (1:N, unique user+type+value)
        ├─ Address (1:N)
        ├─ Session (1:N, id = sha256(token))
        └─ PasswordResetToken (1:N, tokenHash unique, single-use)

Catalog
  Brand (1:N Product)
  Category (slug+gender unique — "hoodies" exists for MEN and WOMEN)
  Style ─┐
  Product ─┬─ ProductVariant (unique SKU, per-variant stock, index on stock)
           ├─ ProductImage (ordered, primary flag, per-colour)
           ├─ ProductCategory (M2M join)
           ├─ ProductStyle (M2M join)
           └─ ratingAvg/ratingCount/popularityScore (denormalised, engine-maintained)

User activity
  Interaction (userId? | sessionId?, productId, eventType, indexed 4 ways)
  Wishlist ── WishlistItem (unique wishlist+product)
  Review (unique product+user, 1..5, verified-purchase flag, moderation status)

Commerce
  Cart (userId? | sessionId? unique, status) ── CartItem (unique cart+variant)
  Order (orderNumber unique, snapshots, status machine) ── OrderItem (snapshots)
  Payment (1:1 order, method/status, COD captured on delivery)

Recommendation system
  RecommendationLog (slot, productId, anchorProductId, position, score,
                     breakdown JSON, reason, algorithm — the impression record)
  RecommendationFeedback (unique log+eventType: CLICK/WISHLIST_ADD/CART_ADD/PURCHASE/DISLIKE)
  ProductSimilarity (unique A+B, cosine similarity, method, computedAt)

Content
  BlogPost (editorial SEO surface)
```

## Key constraints

- `Product.slug`, `User.email`, `ProductVariant.sku`, `Order.orderNumber` — unique.
- `Review (productId, userId)` — one review per user per product (DB-enforced).
- `WishlistItem (wishlistId, productId)`, `CartItem (cartId, variantId)` — unique pairs.
- `Category (slug, genderTarget)` — composite unique.
- Indices: interactions `(userId, productId)`, `(productId)`, `(sessionId)`, `(createdAt)`;
  recommendation logs `(slot, impressedAt)`, `(userId)`; variants `(stock)`; orders
  `(userId)`, `(status)`, `(placedAt)`.
- Cascades: user deletion wipes their sessions/interactions/wishlist/reviews; order items
  survive (Restrict on Product/Variant) so history is never orphaned.

## Migrations

- `prisma/migrations/…_init/migration.sql` — the initial migration (schema + CHECK
  constraints on role/gender/status/eventType/rating/price/stock columns).
- **Sandbox/demo**: `bunx prisma db push` keeps the SQLite file in sync (the platform's dev
  runner does this automatically on boot).
- **PostgreSQL production**: change `datasource db { provider = "sqlite" }` to
  `"postgresql"` and set `DATABASE_URL`, then:
  ```bash
  bunx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > pg-init.sql
  # apply via your migration tool, or simply:
  docker compose run --rm migrate   # uses prisma migrate deploy
  ```
  Migration SQL is connector-specific — regenerate rather than reusing the SQLite file
  (one command above).

## Seeding

`prisma/seed.js` (+ `prisma/seed-data.js`) builds a coherent demo world:

- 10 brands · 27 gendered categories · 8 styles
- 62 products → 562 variants (unique SKUs, deliberate low-stock + one fully OOS product)
- 12 users (1 admin + 11 style personas with quiz preferences and sizes)
- ~295 interactions forming **real taste clusters** (streetwear, minimalist, formal, sporty,
  vintage, feminine-luxury) so collaborative filtering has genuine structure
- 51 orders with snapshots and COD payments (revenue = PAID only)
- 33 reviews (verified purchases auto-approved; two held for moderation)
- CF similarity + popularity precomputed **through the real engine** at seed time
- 4 editorial blog posts

Re-run any time: `bun run db:reset && bun run db:seed` (or `node prisma/seed.js`).
