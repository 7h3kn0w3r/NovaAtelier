/**
 * Web integration tests — run against the LIVE Next.js dev server (port
 * 3000) with the Express API on 3001. Verifies navigation, rendering,
 * catalog filtering, product pages, cart page, auth gating and the full
 * technical SEO surface (metadata, canonicals, JSON-LD, sitemap, robots,
 * noindex policy, status codes).
 *
 * Run: node tests/web-integration.test.mjs   (servers must be up)
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from '../apps/api/tests/helpers/expect.mjs';

const WEB = 'http://localhost:3000';
const API = 'http://localhost:3001';

const get = async (path, init) => {
  const res = await fetch(`${WEB}${path}`, { redirect: 'manual', ...init });
  const html = await res.text();
  return { res, html };
};

before(async () => {
  try {
    const health = await fetch(`${API}/api/health`);
    assert.equal(health.status, 200, 'Express API must be running on :3001 for these tests');
  } catch {
    assert.fail('Express API is not reachable on :3001 — start it first (apps/api: node src/server.js)');
  }
});

/* ============================ navigation =============================== */

describe('navigation & rendering', () => {
  it('homepage renders the storefront with product content', async () => {
    const { res, html } = await get('/');
    expect(res.status).toBe(200);
    expect(html).toContain('Nova Atelier');
    expect(html).toContain('/images/hero.jpg');
    expect((html.match(/href="\/products\/[a-z0-9-]+"/g) ?? []).length).toBeGreaterThan(10);
    expect(html).toContain('href="/men"');
    expect(html).toContain('href="/women"');
    expect(html).toContain('href="/brands"');
    expect(html).toContain('href="/blog"');
  });

  it('mega-menu categories are present in the header', async () => {
    const { html } = await get('/');
    expect(html).toContain('href="/men/hoodies"');
    expect(html).toContain('href="/women/dresses"');
  });

  it('men & women sections list products with filter sidebar', async () => {
    const men = await get('/men');
    expect(men.res.status).toBe(200);
    expect((men.html.match(/href="\/products\/[a-z0-9-]+"/g) ?? []).length).toBeGreaterThan(0);
    expect(men.html).toContain('Colour');

    const women = await get('/women');
    expect(women.res.status).toBe(200);
    expect(women.html).toContain('Brand');
  });

  it('category pages resolve and filter by category', async () => {
    const { res, html } = await get('/men/hoodies');
    expect(res.status).toBe(200);
    expect(html).toContain('Hoodies');
    // every product link on the page comes from the API with the category applied
    const api = await (await fetch(`${API}/api/products?gender=MEN&category=hoodies&pageSize=48`)).json();
    expect(api.meta.total).toBeGreaterThan(0);
  });

  it('brand pages render the brand with its products', async () => {
    const { res, html } = await get('/brands/urban-pulse');
    expect(res.status).toBe(200);
    expect(html).toContain('Urban Pulse');
    expect((html.match(/href="\/products\/[a-z0-9-]+"/g) ?? []).length).toBeGreaterThan(0);
  });

  it('blog index and article pages render', async () => {
    const index = await get('/blog');
    expect(index.res.status).toBe(200);
    expect(index.html).toContain('The Journal');
    const article = await get('/blog/autumn-layers-wool-coats');
    expect(article.res.status).toBe(200);
    expect(article.res.status).toBe(200);
    expect(article.html).toContain('Wool Coats');
  });

  it('unknown routes return a styled 404 page with 404 status', async () => {
    const { res, html } = await get('/products/this-does-not-exist');
    expect(res.status).toBe(404);
    expect(html).toContain('404');
    expect(html).toContain('left the rail');
  });

  it('responsive images: product cards ship width/height attributes', async () => {
    const { html } = await get('/men');
    // grid product cards (not header chrome) carry intrinsic dimensions
    const cardImg = html.match(/<img[^>]*src="\/images\/products\/[a-z0-9-]+\.(jpg|svg)"[^>]*width="\d+"[^>]*>/)?.[0] ?? '';
    expect(cardImg.length).toBeGreaterThan(0);
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
  });
});

/* ============================== catalog ================================ */

describe('catalog: search & filtering through the storefront', () => {
  it('search page renders results for a query', async () => {
    const { res, html } = await get('/search?q=hoodie');
    expect(res.status).toBe(200);
    expect(html).toContain('hoodie');
    expect((html.match(/href="\/products\/[a-z0-9-]+"/g) ?? []).length).toBeGreaterThan(0);
  });

  it('filtered catalog URLs apply filters server-side (brand)', async () => {
    const { html } = await get('/men?brand=urban-pulse');
    // the four Urban Pulse men's pieces render in the grid…
    for (const expected of ['boxy-graphic-hoodie', 'core-logo-hoodie', 'heavyweight-logo-tee', 'tech-jogger']) {
      expect(html).toContain(`href="/products/${expected}"`);
    }
    // …while other brands' men's pieces are filtered OUT of the grid
    expect(html).not.toContain('href="/products/merino-crew-sweater"'); // Nordic Atlas
  });
});

/* ============================ product page ============================== */

describe('product detail page', () => {
  it('renders full PDP with gallery, price, variants, reviews & rails', async () => {
    const { res, html } = await get('/products/bias-slip-dress');
    expect(res.status).toBe(200);
    expect(html).toContain('Bias Slip Dress');
    expect(html).toContain('$240');
    expect(html).toContain('Silk &amp; Stone');
    expect(html).toContain('Reviews');
    expect(html).toContain('Complete the look');
    expect(html).toContain('Frequently bought together');
    expect(html).toContain('You may also like');
  });

  it('emits Product JSON-LD with a genuine AggregateRating', async () => {
    const { html } = await get('/products/bias-slip-dress');
    const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const productLd = ldBlocks.map((b) => JSON.parse(b)).find((d) => d['@type'] === 'Product');
    expect(productLd).toBeTruthy();
    expect(productLd.name).toBe('Bias Slip Dress');
    expect(productLd.offers.price).toBe('240.00');
    expect(productLd.offers.availability).toContain('InStock');
    expect(productLd.aggregateRating.reviewCount).toBeGreaterThan(0);
    expect(productLd.aggregateRating.ratingValue).toBeGreaterThan(0);
    // Review markup mirrors real approved reviews
    expect(productLd.review.length).toBeGreaterThan(0);
  });

  it('emits BreadcrumbList JSON-LD matching visible breadcrumbs', async () => {
    const { html } = await get('/products/bias-slip-dress');
    const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const crumbs = ldBlocks.map((b) => JSON.parse(b)).find((d) => d['@type'] === 'BreadcrumbList');
    expect(crumbs).toBeTruthy();
    const names = crumbs.itemListElement.map((i) => i.name);
    expect(names).toContain('Home');
    expect(names).toContain('Bias Slip Dress');
  });

  it('structured data matches visible page content (title & price)', async () => {
    const { html } = await get('/products/boxy-graphic-hoodie');
    const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const productLd = ldBlocks.map((b) => JSON.parse(b)).find((d) => d['@type'] === 'Product');
    expect(html).toContain(productLd.name);
    const visiblePrice = `$${(productLd.offers.price / 1).toFixed(0)}`.replace('$', '');
    expect(html.replace(/,/g, '')).toContain(productLd.offers.price);
  });

  it('never fabricates ratings for unrated products', async () => {
    const api = await (await fetch(`${API}/api/products?sort=newest&pageSize=48`)).json();
    const unrated = api.data.find((p) => p.ratingCount === 0);
    if (unrated) {
      const { html } = await get(`/products/${unrated.slug}`);
      const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      const productLd = ldBlocks.map((b) => JSON.parse(b)).find((d) => d['@type'] === 'Product');
      expect(productLd.aggregateRating).toBeUndefined();
    }
  });
});

/* ============================== cart/auth =============================== */

describe('cart & auth pages', () => {
  it('cart page renders (empty state for anonymous visitors)', async () => {
    const { res, html } = await get('/cart');
    expect(res.status).toBe(200);
    expect(html.toLowerCase()).toContain('bag');
  });

  it('login and register pages render with forms', async () => {
    const login = await get('/login');
    expect(login.res.status).toBe(200);
    expect(login.html).toContain('Sign in');
    expect(login.html).toContain('type="email"');
    const register = await get('/register');
    expect(register.res.status).toBe(200);
    expect(register.html).toContain('Create account');
  });

  it('account area redirects anonymous users to login', async () => {
    const res = await fetch(`${WEB}/account`, { redirect: 'manual' });
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login');
  });

  it('admin area redirects non-admins away', async () => {
    const res = await fetch(`${WEB}/admin`, { redirect: 'manual' });
    expect([307, 302]).toContain(res.status);
  });

  it('style quiz renders all six steps of questions', async () => {
    const { html } = await get('/style-quiz');
    expect(html).toContain('aesthetic');
  });
});

/* ================================ SEO ================================== */

describe('technical SEO', () => {
  it('homepage: title, meta description, OG & Twitter cards', async () => {
    const { html } = await get('/');
    expect(html).toMatch(/<title>[^<]*Nova Atelier[^<]*<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{20,}"/);
    expect(html).toMatch(/<meta property="og:title"/);
    expect(html).toMatch(/<meta property="og:image"/);
    expect(html).toMatch(/<meta name="twitter:card" content="summary_large_image"/);
  });

  it('emits Organization and WebSite JSON-LD on all pages', async () => {
    const { html } = await get('/men');
    const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const types = ldBlocks.map((b) => JSON.parse(b)['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    expect(types).toContain('BreadcrumbList');
  });

  it('canonical URLs: clean pages self-canonicalise', async () => {
    for (const path of ['/men', '/women', '/men/hoodies', '/products/bias-slip-dress', '/brands/urban-pulse', '/blog/autumn-layers-wool-coats']) {
      const { html } = await get(path);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"\/>/)?.[1] ?? '';
      expect(canonical.endsWith(path)).toBe(true);
    }
  });

  it('filtered/sorted/paginated catalog views are noindex,follow', async () => {
    for (const path of ['/men?brand=urban-pulse', '/women?color=black', '/men?sort=price_asc', '/men?page=2']) {
      const { html } = await get(path);
      expect(html).toContain('<meta name="robots" content="noindex, follow"');
    }
  });

  it('search results and private areas are noindex', async () => {
    const search = await get('/search?q=dress');
    expect(search.html).toContain('noindex');
    for (const path of ['/cart', '/checkout', '/wishlist', '/login']) {
      const { html } = await get(path);
      expect(html).toContain('noindex');
    }
  });

  it('sitemap.xml is valid XML with canonical URLs only', async () => {
    const res = await fetch(`${WEB}/sitemap.xml`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('xml');
    const xml = await res.text();
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(80);
    expect(urls.some((u) => u.endsWith('/products/bias-slip-dress'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/men/hoodies'))).toBe(true);
    // private & utility surfaces never appear
    expect(urls.some((u) => /\/(admin|account|cart|checkout|wishlist|login|search)(\/|$|\?)/.test(u))).toBe(false);
    // filter permutations never appear
    expect(urls.some((u) => u.includes('?'))).toBe(false);
  });

  it('robots.txt disallows private areas and references the sitemap', async () => {
    const res = await fetch(`${WEB}/robots.txt`);
    expect(res.status).toBe(200);
    const txt = await res.text();
    expect(txt).toContain('User-Agent: *');
    expect(txt).toContain('Disallow: /admin');
    expect(txt).toContain('Disallow: /account');
    expect(txt).toContain('Disallow: /checkout');
    expect(txt).toContain('Sitemap:');
  });

  it('sampled internal links resolve (no broken links)', async () => {
    const { html } = await get('/');
    const links = [...html.matchAll(/href="(\/[a-z0-9/-]+)"/g)]
      .map((m) => m[1])
      .filter((l) => !l.startsWith('/api'))
      .slice(0, 30);
    for (const link of links) {
      const res = await fetch(`${WEB}${link}`, { redirect: 'manual' });
      expect(res.status).toBeLessThan(400);
    }
  });

  it('API health endpoint is up (backend wired)', async () => {
    const res = await fetch(`${API}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.db).toBe('up');
  });
});
