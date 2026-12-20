# SEO Implementation

SEO is a first-class subsystem, not a coat of paint. Verified by the automated suite
(`tests/web-integration.test.mjs` — metadata, canonicals, JSON-LD, sitemap, robots, noindex
policy, link integrity, status codes).

## Rendering strategy

| Surface | Strategy |
|---|---|
| Product pages | Server-rendered (RSC) with 120s revalidation + `generateStaticParams` from the API's canonical inventory |
| Catalog / category / brand / blog | RSC with cookie-forwarded fetches; 60–600s revalidation |
| Homepage rails | Trending/for-you `no-store` (personalised); rest cached |
| Private/account/admin | Always dynamic, always `noindex` |

LCP/CLS/INP hygiene: hero uses `fetchPriority="high"` with intrinsic dimensions; product
imagery ships `width`/`height` + `loading="lazy"` + `decoding="async"` (verified by test);
fonts load via `next/font` with `display: swap` (Playfair Display + Inter, self-hosted by
the framework — no render-blocking third-party font CSS); JSON-LD is server-rendered in
the initial HTML.

## URL architecture

Clean, stable, hierarchical URLs only:

```
/                         /men          /women         /new-arrivals    /trending
/men/[category]           /women/[category]            /brands          /brands/[slug]
/products/[slug]          /blog         /blog/[slug]   /style-quiz
```

## Metadata

Every route exports `generateMetadata` or static metadata:

- **Unique titles/descriptions** per product (title = `{name} — {brand} · {price}`),
  category, brand, blog post, collection page. Title template: `%s · Nova Atelier`.
- **Canonical URLs** on all indexable pages (`alternates.canonical`), driven by
  `NEXT_PUBLIC_SITE_URL` via `metadataBase`.
- **Open Graph + Twitter cards** everywhere (product pages use `product` imagery with
  correct dimensions; blog uses `article` type with `publishedTime` and authors).
- `robots` directives in metadata (not just robots.txt) so Google treats them per-URL.

## Structured data (JSON-LD, server-rendered)

| Type | Where | Notes |
|---|---|---|
| `Organization` | all pages (layout) | name/url/logo/description, `sameAs` socials from env |
| `WebSite` + `SearchAction` | all pages | site search wiring |
| `Product` + `Offer` | product pages | price/availability/condition; **only genuine in-stock state** |
| `AggregateRating` | product pages | **only when approved reviews exist** — never fabricated (verified by test) |
| `Review` | product pages | mirrors the visible approved reviews (top 3) |
| `BreadcrumbList` | product/category/brand/blog pages | matches the visible breadcrumb UI exactly |
| `Article` | blog posts | headline/author/publisher/dates |

Structured data is generated from the same API payloads that render the visible page —
it cannot drift from content (test: `structured data matches visible page content`).

## Sitemap

`app/sitemap.ts` → `/sitemap.xml` (MetadataRoute). Source of truth: **the API's canonical
URL inventory** (`GET /api/seo/sitemap`) built from active products, categories, brands and
published posts with `lastModified` (product `updatedAt`/`publishedAt`). 111 URLs in the
demo store. Exclusions are deliberate: no private areas, no search, no filter
permutations, no paginated URLs (page 1 is the canonical). Revalidated hourly.

## robots.txt

`app/robots.ts` → `User-Agent: *`, `Allow: /`, disallows `/api/`, `/admin`, `/account`,
`/cart`, `/checkout`, `/order-confirmation`, `/wishlist`, all auth pages, `/search`, and
filter/sort/page query permutations (`/*?*brand=` etc.). Declares the sitemap.
**robots.txt is a crawl directive, not security** — every private surface is independently
gated by server-side auth.

## Duplicate-content policy

| URL state | Policy |
|---|---|
| Clean catalog/category/brand URL | canonical, indexable |
| Any filtered variant (`?brand=`, `?color=`, `?size=`, `?style=`, `?price*`, `?inStock`) | **noindex, follow** + canonical to the clean URL |
| Sorted views (`?sort=`) | noindex, follow |
| Pagination `page>1` | noindex, follow (page 1 canonical) |
| Search results | noindex, follow |
| Private/transactional pages | noindex, nofollow |

Filter permutations can never enter the index — enforced at the metadata layer (Next
renders `<meta name="robots" content="noindex, follow">`), in robots.txt patterns, and by
the sitemap's inventory. Verified by automated tests for all four filter families.

## Google integration readiness (setup)

1. **Search Console**: verify the deployed origin, submit `https://your-domain/sitemap.xml`.
   Ownership of a sitemap ≠ indexing — monitor Coverage + Enhancements → Product structured
   data after launch.
2. **Google Analytics 4**: add your measurement ID and one script tag in
   `src/app/layout.tsx` (or via `@next/third-parties`). No analytics is bundled by default —
   the demo ships zero third-party scripts.
3. **Google Merchant Center**: product feeds derive from the same Product JSON-LD (price in
   decimal dollars via `Offer.price`, availability, GTIN-free with brand+SKU). Point the
   feed at `/products/*` pages or generate a feed endpoint from
   `GET /api/products?pageSize=48`.
4. **Rich Results Test / Schema Validator**: product and article pages are ready for
   copy-paste validation; the JSON-LD mirrors visible content by construction.

## Performance SEO checklist

- Server rendering everywhere public (RSC), personalised islands isolated.
- Intrinsic image dimensions + lazy loading + async decoding (test-enforced).
- Self-hosted fonts with `display: swap`; no layout-shifting font swaps (CLS).
- Data-layer caching (API memory cache + Next fetch revalidation tags).
- No client-side data waterfalls on public pages — content is present in the first HTML
  byte stream (crawlable without JS execution).
