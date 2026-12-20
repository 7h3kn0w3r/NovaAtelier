# Nova Atelier — Technical Audit, Optimization & Testing Report

**Updated project path:** `F:\New folder (10)\download\NovaAtelier_Updated`
**Original backup (untouched):** `F:\New folder (10)\download\ECommerce_Final_Updated_Project\ECommerce_Final_Updated_Project`

---

## 1. Root Causes Discovered & Fixes Implemented

### A. Backend & API Stabilization
1. **`GET /api/recommendations/new-arrivals?limit=40` → HTTP 400 `VALIDATION_ERROR`**
   - **Root cause:** `limitSchema` in `apps/api/src/modules/recommendations/recommendations.routes.js` capped `limit` at `24`, while `src/app/new-arrivals/page.tsx` requested `limit=40`.
   - **Fix:** Raised `limitSchema` max from `24` to `60` (validation remains enforced) and bounded `budgetMax` (`min(0).max(1_000_000_00)`).
2. **Double-prefix 404 in admin product editor (`src/app/admin/products/[id]/page.tsx`)**
   - **Root cause:** Called `api.get('/api/products/filters')`, which double-prefixed into `/api/api/products/filters`.
   - **Fix:** Changed to `api.get<{ styles: ... }>('/products/filters')`.
3. **Cart revival after checkout (`apps/api/src/modules/cart/cart.routes.js`)**
   - **Root cause:** `getOrCreateCart` only revived `ABANDONED` carts to `ACTIVE`, leaving `CONVERTED` carts mislabeled after a shopper added new items.
   - **Fix:** Revives both `ABANDONED` and `CONVERTED` carts to `ACTIVE` and updates in-memory status.
4. **Admin dashboard O(n × m) aggregation (`apps/api/src/modules/admin/admin.routes.js`)**
   - **Root cause:** Nested `productCats.filter(...)` inside the `soldItems` loop.
   - **Fix:** Indexed `productCats` into a `Map<productId, string[]>` for O(n + m) aggregation.
5. **SQLite incompatibility in `PUT /api/users/me/preferences` (`apps/api/src/modules/users/users.routes.js`)**
   - **Root cause:** Used `skipDuplicates: true` in `prisma.userSize.createMany`, which is PostgreSQL-only in Prisma.
   - **Fix:** Deduplicates `(type, value)` pairs in JavaScript before inserting.
6. **Non-blocking recommendation logging & analytics N+1 fix (`apps/api/src/modules/recommendations/recommendations.service.js`)**
   - **Fix:** `logSlot` assigns `item.logId` synchronously and writes `recommendationLog.createMany` asynchronously so GET endpoints do not block on DB inserts. `getAnalytics` replaces the `2N` per-slot count loop with a single `findMany` + in-memory aggregation.
7. **Parallelized repository queries**
   - **Fix:** Parallelized `getCatalog` and `getUserPreferences` in `recommendations.repository.js` and `serializePreferences` in `users.routes.js` via `Promise.all`.

### B. Database Optimization (Non-Destructive)
- Added indexes in `prisma/schema.prisma` (applied via `prisma db push --skip-generate`, zero data loss):
  - `Product`: `@@index([isActive, publishedAt])`, `@@index([isActive, popularityScore])`, `@@index([brandId])`, `@@index([genderTarget])`
  - `Review`: `@@index([status])`
  - `Order`: `@@index([userId, status])`
- Preserved all existing records: 12 users, 62 products, 562 variants, 51 orders, 235 interactions, 33 reviews, 31 wishlist items, 124 product images, 4 blog posts, 3 coupons, 3 abandoned carts.

### C. Recommendation Engine & Personalization Fixes
1. **100× collaborative-filtering scale mismatch (`recommendations.service.js`)**
   - **Root cause:** `cfUserScores()` returns similarity scores in `[0, 1]`, while `fuseScores()` expects all component scores in `[0, 100]`.
   - **Fix:** Scaled `cf` to `[0, 100]` (`Math.min(100, Math.max(0, rawCf * 100))`) before fusion. CF now meaningfully contributes (e.g., Maya #2 *Column Midi Dress* — `"Because you liked Cashmere Crew"`, `collaborative: 19.7`).
2. **Gender/category preference contamination**
   - **Root cause:** `prisma/seed.js` and `PUT /api/users/me/preferences` inserted both `MEN:*` and `WOMEN:*` category rows regardless of the user's declared `gender` preference. Omar (`MEN`, 0 women's interactions) was being recommended `Baby Tee Boxy Fit`, `Utility Mini Skirt`, `Cropped Graphic Hoodie`, and `Form Legging`.
   - **Fix:** Scoped category resolution by `gender` when `MEN` or `WOMEN` is selected in `users.routes.js` and `seed.js`; removed 28 contaminated cross-gender `UserPreferenceCategory` rows across 10 users in the updated DB; and enforced behavior-backed gender scoping in `getForYou` (allows opposite-gender recommendations only when supported by actual positive interactions—e.g., Sofia retains legitimate cross-gender streetwear backed by her 5 `MEN` interactions, while Omar gets exclusively `MEN`/`UNISEX`).
3. **Nonsensical `"Matches your all picks"` explanations**
   - **Root cause:** `season:ALL` was included in product feature vectors and interaction taste tags.
   - **Fix:** Excluded `season:ALL` in `features.js` and `profiles.js`.
4. **Rebuilt CF similarities & popularity scores:** `578` similarity pairs across `62` items and `11` users.

### D. Product Image & Asset Fixes
- **Root cause:** `prisma/seed.js` hardcoded `/images/products/<slug>.jpg` for all 62 products, though only 26 have `.jpg` photos and 36 have `.svg` illustrations. (`admin.routes.js` `POST /products` had the same assumption.)
- **Fix:**
  - Updated all 36 broken `ProductImage` DB rows in `NovaAtelier_Updated\db\custom.db` to their matching existing `.svg` assets.
  - Updated `seed.js` and `admin.routes.js` to check file existence before assigning `.jpg` vs `.svg`.
  - Added a loop-safe `onError` fallback to `/images/products/<slug>.svg` in `src/components/store/product-card.tsx`.
- **Verification:** **62 / 62** product images returned HTTP `200 OK` (`0` missing).

### E. Frontend Performance, Rendering & Hidden Runtime Bugs
- **Avoided forced dynamic rendering:** Updated `src/lib/api.ts` so `headers()` is only read when `cookie === true`, and passed `{ cookie: false, revalidate }` on public fetches in `layout.tsx` (1h), `page.tsx`, `new-arrivals/page.tsx`, `trending/page.tsx`, and `products/[slug]/page.tsx`.
  - **Result:** All 62 `/products/[slug]` routes are now **`● SSG`** (`2m` revalidate) and `/cart`, `/checkout`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/style-quiz`, `/wishlist` are **`○ Static`** (`1h` revalidate).
- **Eliminated guest 401 errors:** `session-provider.tsx` now checks `na_csrf` before bootstrapping, resolves `/auth/me` first, and only calls `/wishlist/ids` when `user !== null`. Verified **0** `/api/wishlist/ids` calls and **0** 401s on anonymous load.
- **Navigation & re-render cleanup:** Converted `<a href>` to Next.js `<Link>` and `document.getElementById` to `useRef` in `recommendation-rail.tsx`; removed unused `openMenu` hover state in `header.tsx`.
- **TypeScript & real runtime crashes fixed (`ignoreBuildErrors: false`):**
  - `src/app/wishlist/page.tsx`: Fixed double `.data.data.variants` crash on "Move to bag".
  - `src/app/checkout/page.tsx`: Fixed double `.data.data` preventing phone prefill.
  - `src/app/account/preferences/page.tsx`: Normalized `{ id, name, slug }[]` API responses to `string[]` slugs so toggling/saving preferences works cleanly.
  - `src/lib/api.ts`: Made `apiMeta<T>` generic.
  - `src/app/layout.tsx`: Removed explicit weight arrays on variable Google Fonts (`Playfair_Display`, `Inter`) to fix the Next.js 16 `next/font/google` build crash.
  - `tsconfig.json`: Added `"types": ["node"]` and excluded `examples/`.

### F. Windows PowerShell Launcher
- Replaced the broken 24-line `Run-NovaAtelier.ps1` (which overwrote `next.config.ts`) with a validated PowerShell launcher that checks Node 20+, `bun`/`npm`, ports 3000 & 3001, installs dependencies only when missing, runs health checks, launches API & web in separate windows, supports `-Prod` / `-NoBrowser`, prints stop instructions, and never runs destructive DB commands.
- Syntax validated: `Parser::ParseFile` → **0 errors (801 tokens)**.

---

## 2. Before & After Measurements

| Metric | Before | After |
|---|---|---|
| `GET /api/recommendations/new-arrivals?limit=40` | HTTP `400 VALIDATION_ERROR` | HTTP `200 OK` (4 ms via port 3000 proxy, 32.8 ms direct) |
| Missing/404 product images in DB | **36 / 124** rows broken | **0 / 124** broken (**62 / 62** products HTTP `200 OK`) |
| Cross-gender category contamination | **28** contaminated rows across 10 users | **0** contaminated rows |
| Omar `"Selected for you"` women's-only items | **4 / 10** (`Baby Tee`, `Mini Skirt`, `Cropped Hoodie`, `Form Legging`) | **0 / 10** (100% `MEN` / `UNISEX`) |
| Collaborative filtering in hybrid fusion | Inactive (0–1 vs 0–100 scale mismatch) | Active (e.g. Maya #2 `collaborative: 19.7`) |
| Guest load `/api/wishlist/ids` 401 error | Guaranteed `401` on every guest page | **0** requests for guests |
| TypeScript (`tsc --noEmit --types node`) | `ignoreBuildErrors: true` (hiding 3 runtime bugs) | **0 errors**, `ignoreBuildErrors: false` |
| Production build (`next build --webpack`) | Failed on `next/font/google` | **Passed (94/94 routes; 62 PDPs `● SSG`)** |
| Backend tests (`engine` + `api` + `commerce`) | Windows path failure (`new URL().pathname`, `/tmp`) | **115 / 115 passed** (39 + 56 + 20) |

---

## 3. Recommendation Personalization Verification (Live Browser)

Verified by logging into `http://127.0.0.1:3000` in the browser for each account:

- **Guest (anonymous):** `Daily Crew Socks 3-Pack`, `Longline Wool Coat`, `Beanie Solid`, `Zip-Through Track Jacket`, `Shearling Aviator Jacket`, `Essential Boxy Tee`, `Court Sneaker`, `Puffer Cropped Jacket`, `Selvedge Denim Jean`, `Varsity Bomber Jacket`.
- **Sofia (`sofia@novaatelier.test` — streetwear + sporty):** `Core Logo Hoodie`, `Everyday Runner`, `Utility Mini Skirt`, `Puffer Cropped Jacket`, `Tech Jogger`, `Beanie Solid`, `Seamless Training Top`, `Essential Boxy Tee`, `Silk-Blend Scarf`, `Canvas Tote`.
- **Maya (`maya@novaatelier.test` — minimalist + luxury):** `Slingback Heel`, `Column Midi Dress`, `Double-Breasted Wool Coat`, `Cashmere Crew`, `Silk Scarf Print Dress`, `Cropped Tweed Jacket`, `Pleated Midi Skirt`, `Daily Crew Socks 3-Pack`, `Puffer Cropped Jacket`, `Shearling Aviator Jacket`.
- **Omar (`omar@novaatelier.test` — menswear streetwear/casual):** `Canvas Tote`, `Tech Jogger`, `Runway Trainer`, `Silk-Blend Scarf`, `Varsity Bomber Jacket`, `Oxford Shirt`, `Slub Cotton Tee`, `Wool Suit Trouser`, `Selvedge Denim Jean`, `Wax Trucker Jacket`.

**Pairwise top-10 overlap:**
- Sofia vs Maya: **1 / 10 shared** (90% distinct)
- Maya vs Omar: **0 / 10 shared** (100% distinct)
- Sofia vs Omar: **3 / 10 shared** (expected unisex streetwear/accessory overlap)

---

## 4. Windows PowerShell Setup & Startup Guide

### Prerequisites
- Node.js 20+
- npm (included with Node.js) or Bun 1.x

### Quick Start (Recommended)
```powershell
Set-Location "F:\New folder (10)\download\NovaAtelier_Updated"
powershell -ExecutionPolicy Bypass -File .\Run-NovaAtelier.ps1
```
Production mode (after building):
```powershell
powershell -ExecutionPolicy Bypass -File .\Run-NovaAtelier.ps1 -Prod
```

### Demo Accounts
| Role | Email | Password | Profile |
|---|---|---|---|
| Admin | `admin@novaatelier.test` | `Admin123!` | Full admin console |
| Customer | `sofia@novaatelier.test` | `Demo123!` | Streetwear + sporty |
| Customer | `maya@novaatelier.test` | `Demo123!` | Minimalist + luxury |
| Customer | `omar@novaatelier.test` | `Demo123!` | Menswear streetwear |

### Manual Commands (if needed)
- **Database client:** `npx prisma generate`
- **API tests:** `node --test apps/api/tests/engine.test.js apps/api/tests/api.test.js apps/api/tests/commerce.test.js`
- **TypeScript check:** `npx tsc --noEmit`
- **Production build:** `npx next build --webpack`
- **Stop servers:** Close the spawned API/Web PowerShell windows or press `Ctrl+C` in each.

### Known Limitations
- `SIM_CARD` payment is intentionally a deterministic simulation (no real payment gateway).
- Newsletter signup is frontend-only (no SMTP backend).
- Search uses SQLite `contains` (suitable at catalog scale; PostgreSQL `tsvector` recommended at large scale).
