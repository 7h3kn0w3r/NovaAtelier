# REST API Reference

Base URL: `http://localhost:3001` (sandbox gateway path: `/api/*?XTransformPort=3001`).

**Conventions**
- Envelope: `{ "success": true, "data": …, "meta"?: … }` / `{ "success": false, "error": { code, message, details? } }`
- Auth: `na_session` HTTP-only cookie (login/register). Roles re-checked server-side.
- CSRF: mutating requests send `X-CSRF-Token` (from `na_csrf` cookie) **or** the `X-NA-Client: web` header.
- Money: integer **cents** throughout. Pagination: `?page=&pageSize=` with `meta.total/totalPages`.
- Rate limits: auth endpoints 20/15min; global 600/15min (HTTP 429 when exceeded).

---

## Auth — `/api/auth`

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/register` | `{ name, email, password }` | 201, sets session + CSRF cookies |
| POST | `/login` | `{ email, password }` | 200; merges guest cart into the account |
| POST | `/logout` | — | 200 |
| GET | `/me` | — | `{ user: {id,email,name,role} \| null }` |
| GET | `/csrf` | — | issues/returns CSRF token |
| POST | `/forgot-password` | `{ email }` | uniform response (no enumeration); dev mode may return `devResetToken` when `ALLOW_RESET_TOKEN_IN_RESPONSE=true` |
| POST | `/reset-password` | `{ token, password }` | single-use 1h tokens; invalidates all sessions |

## Users — `/api/users` *(auth)*

| Method | Path | Notes |
|---|---|---|
| GET/PATCH | `/me/profile` | name/phone/marketing opt-in |
| GET/POST/PATCH/DELETE | `/me/addresses` | address book, default flag |
| GET | `/me/preferences` | style profile (quiz output + sizes) |
| PUT | `/me/preferences` | full-replace: `{ styles[], colors[], brands[], budgetMin/Max, categories[], occasions[], seasons[], gender, sizes[] }` |

## Catalog

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products` | filters: `q, gender, category, brand (csv slugs), style (csv), color (csv), size (csv), priceMin, priceMax, inStock, featured`; sort: `newest, popular, price_asc, price_desc, rating`; meta includes resolved `category` |
| GET | `/api/products/filters?gender=` | facet options for sidebars |
| GET | `/api/products/featured?take=` | curated edit |
| GET | `/api/products/:slug` | full detail: variants, images, categories, styles, reviews preview |
| GET | `/api/products/:slug/reviews` | approved reviews, paginated |
| GET | `/api/categories?gender=` | with product counts |
| GET | `/api/categories/:slug?gender=` | resolve one category |
| GET | `/api/brands` · `/api/brands/:slug` | brand directory + brand products |
| GET | `/api/blog` · `/api/blog/:slug` | editorial posts |
| GET | `/api/search?q=` | product search (name/description/brand) |
| GET | `/api/search/suggest?q=` | typeahead: products + brands + categories |

## Cart — `/api/cart` *(works for guests via `na_guest` cookie)*

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/` | — | items + **server-computed** totals (live prices) |
| POST | `/items` | `{ variantId, quantity }` | validates stock; records `CART_ADD` interaction |
| PATCH | `/items/:itemId` | `{ quantity }` | 0 removes; validates stock; records `CART_REMOVE` |
| DELETE | `/items/:itemId` | — | records `CART_REMOVE` |
| DELETE | `/` | — | clear |

## Orders — `/api/orders` *(auth)*

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/checkout` | `{ addressId? , address?, paymentMethod: "COD", customerNotes? }` | transactional; atomic stock decrements; snapshots; 409 on oversell |
| GET | `/` | — | order history, paginated |
| GET | `/:orderNumber` | — | ownership-scoped detail |
| POST | `/:orderNumber/cancel` | `{ reason? }` | eligible: PENDING_PAYMENT/CONFIRMED/PROCESSING; restores stock |

## Reviews — `/api/reviews` *(auth to write)*

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/` | `{ productId, rating 1-5, title?, body }` | verified purchasers → APPROVED; others → PENDING; one per user/product (409) |
| GET | `/mine` | — | own reviews incl. pending |

## Wishlist — `/api/wishlist` *(auth)*

`GET /` · `GET /ids` · `POST /items {productId}` (records WISHLIST_ADD) · `DELETE /items/:productId` (records WISHLIST_REMOVE)

## Interactions — `/api/interactions`

`POST / { productId, eventType, source? }` — events: VIEW, CLICK, WISHLIST_ADD/REMOVE, CART_ADD/REMOVE, PURCHASE, DISLIKE. Guest events attributed via `na_guest`.

## Recommendations — `/api/recommendations`

| Method | Path | Notes |
|---|---|---|
| GET | `/for-you?limit=&includeOutOfStock=&occasion=&budgetMax=` | hybrid pipeline; items carry `score`, `reason`, `breakdown`, `logId` |
| GET | `/trending?limit=` | time-decayed popularity + diversity |
| GET | `/new-arrivals?limit=` | recency (≤ ~67 days) |
| GET | `/recently-viewed?limit=&exclude=` | per-viewer history |
| GET | `/similar/:productId?limit=` | item-CF + content similarity |
| GET | `/complete-the-look/:productId?limit=` | complementary categories, aesthetic-affine |
| GET | `/frequently-bought-together/:productId?limit=` | co-purchase counts; CF fallback when thin |
| POST | `/feedback` | `{ logId, eventType }` — CLICK/WISHLIST_ADD/CART_ADD/PURCHASE/DISLIKE |

## Admin — `/api/admin` *(ADMIN role)*

| Method | Path | Notes |
|---|---|---|
| GET | `/dashboard` | totals (revenue = PAID only), 14-day revenue timeline, best sellers, popular categories, inventory warnings, recent orders |
| GET | `/products` · POST `/products` · GET/PATCH/DELETE `/products/:id` | catalogue CRUD; delete soft-deactivates when order history exists |
| POST | `/products/:id/variants` · PATCH `/variants/:variantId` · PATCH `/inventory/:variantId` | variants & stock |
| GET | `/orders` · `/orders/:orderNumber` · PATCH `/orders/:orderNumber/status` | status machine (CONFIRMED→PROCESSING→SHIPPED→DELIVERED; DELIVERED captures COD payment; CANCELLED restocks) |
| GET | `/reviews?status=` · PATCH `/reviews/:id/status` | moderation queue; recomputes rating aggregates |
| GET | `/users` · PATCH `/users/:id` | roles/activation (self-demotion blocked) |
| GET | `/recommendation-analytics?days=&evaluate=true` | CTR/conversion/coverage/diversity + per-slot + offline P@8/R@8 |
| POST | `/recommendations/rebuild` | recompute CF similarity + popularity |

## SEO & health

| Method | Path | Notes |
|---|---|---|
| GET | `/api/seo/sitemap` | canonical URL inventory (products/categories/brands/blog) |
| GET | `/api/seo/site` | organization info for JSON-LD |
| GET | `/api/health` | `{ status, db, uptime, cache }` |

### Error codes

`BAD_REQUEST` 400 · `UNAUTHORIZED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `CONFLICT` 409 (stock/duplicates/invalid transitions) · `RATE_LIMITED` 429 · `VALIDATION_ERROR` 400 · `INTERNAL` 500 (no internals leaked).
