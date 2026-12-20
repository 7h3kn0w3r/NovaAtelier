/**
 * Generates elegant editorial SVG placeholders for:
 *  - every product ({slug}.svg primary + {slug}-detail.svg)
 *  - brand logos ({slug}.svg)
 *  - category tiles ({gender}-{slug}.svg)
 *  - blog covers ({slug}.svg)
 * AND repairs DB ProductImage rows whose .jpg doesn't exist (points them
 * at the SVG fallback instead). Guarantees zero broken image URLs.
 *
 * Run: node scripts/ensure-svg-placeholders.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const prisma = new PrismaClient();

const PALETTES = [
  ['#efe9dd', '#c9bda9', '#6f6a5e'], ['#e8e2d6', '#a89a82', '#54503f'],
  ['#e5e0d8', '#9a8f7a', '#4a4436'], ['#ded7c9', '#b18a55', '#5c4a33'],
  ['#e3ddd2', '#8d9478', '#4a5040'], ['#e0dcd4', '#7d8494', '#3d4354'],
  ['#e8dfd8', '#b08a8a', '#5c4444'], ['#e6e0d2', '#a9a06d', '#565035'],
];

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function productSvg({ name, brand, price, colorHex, slug }) {
  const [bg, mid, ink] = PALETTES[hash(slug) % PALETTES.length];
  const seed = hash(slug);
  const lines = Array.from({ length: 5 }, (_, i) => {
    const y = 90 + i * 46 + (seed % 20);
    return `<line x1="0" y1="${y}" x2="800" y2="${y - 60}" stroke="${mid}" stroke-opacity="0.16" stroke-width="1.2"/>`;
  }).join('');
  const circles = Array.from({ length: 3 }, (_, i) => {
    const cx = 140 + ((seed >> (i * 3)) % 520);
    const cy = 200 + ((seed >> (i * 5)) % 600);
    const r = 60 + ((seed >> (i * 7)) % 140);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${mid}" fill-opacity="0.07"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="${esc(name)} by ${esc(brand)}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}"/>
      <stop offset="1" stop-color="${mid}" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1000" fill="url(#g)"/>
  ${circles}
  ${lines}
  <rect x="0" y="0" width="800" height="1000" fill="none" stroke="${ink}" stroke-opacity="0.12" stroke-width="2"/>
  <text x="60" y="88" font-family="Georgia, serif" font-size="26" letter-spacing="6" fill="${ink}" fill-opacity="0.85">${esc(brand.toUpperCase())}</text>
  <line x1="60" y1="108" x2="740" y2="108" stroke="${ink}" stroke-opacity="0.25"/>
  <text x="60" y="560" font-family="Georgia, serif" font-size="52" font-style="italic" fill="${ink}">${esc(name.split(' ').slice(0, 2).join(' '))}</text>
  <text x="60" y="620" font-family="Georgia, serif" font-size="30" fill="${ink}" fill-opacity="0.7">${esc(name.split(' ').slice(2).join(' '))}</text>
  <rect x="60" y="760" width="54" height="54" rx="27" fill="${colorHex}" stroke="${ink}" stroke-opacity="0.4"/>
  <text x="140" y="795" font-family="Georgia, serif" font-size="24" fill="${ink}" fill-opacity="0.8">NOVA ATELIER</text>
</svg>`;
}

function productDetailSvg({ name, material, colorHex, slug }) {
  const [bg, mid, ink] = PALETTES[hash(`${slug}-detail`) % PALETTES.length];
  const weave = Array.from({ length: 22 }, (_, i) =>
    `<line x1="${i * 38}" y1="0" x2="${i * 38 - 200}" y2="1000" stroke="${mid}" stroke-opacity="0.13"/>`,
  ).join('') + Array.from({ length: 14 }, (_, i) =>
    `<line x1="0" y1="${i * 74}" x2="800" y2="${i * 74}" stroke="${mid}" stroke-opacity="0.1"/>`,
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="${esc(name)} — fabric detail">
  <rect width="800" height="1000" fill="${bg}"/>
  ${weave}
  <circle cx="400" cy="470" r="210" fill="${colorHex}" fill-opacity="0.5" stroke="${ink}" stroke-opacity="0.5" stroke-width="3"/>
  <circle cx="400" cy="470" r="150" fill="none" stroke="${ink}" stroke-opacity="0.35" stroke-dasharray="6 8"/>
  <text x="400" y="750" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-style="italic" fill="${ink}">${esc(material ?? 'Considered fabric')}</text>
  <text x="400" y="790" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="5" fill="${ink}" fill-opacity="0.65">FABRIC &amp; DETAIL</text>
</svg>`;
}

function brandSvg({ name, slug }) {
  const [bg, mid, ink] = PALETTES[hash(`brand-${slug}`) % PALETTES.length];
  const initials = name.split(/[\s&]+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" role="img" aria-label="${esc(name)} monogram">
  <rect width="400" height="200" fill="${bg}"/>
  <rect x="14" y="14" width="372" height="172" fill="none" stroke="${ink}" stroke-opacity="0.3"/>
  <text x="200" y="118" text-anchor="middle" font-family="Georgia, serif" font-size="64" font-style="italic" fill="${ink}">${esc(initials)}</text>
  <text x="200" y="160" text-anchor="middle" font-family="Georgia, serif" font-size="17" letter-spacing="7" fill="${ink}" fill-opacity="0.7">${esc(name.toUpperCase())}</text>
</svg>`;
}

function categorySvg({ name, gender, slug }) {
  const [bg, mid, ink] = PALETTES[hash(`cat-${slug}-${gender}`) % PALETTES.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="${esc(gender)}'s ${esc(name)}">
  <rect width="800" height="1000" fill="${bg}"/>
  <circle cx="400" cy="430" r="240" fill="${mid}" fill-opacity="0.22"/>
  <circle cx="400" cy="430" r="170" fill="none" stroke="${ink}" stroke-opacity="0.3" stroke-width="2"/>
  <text x="400" y="430" text-anchor="middle" font-family="Georgia, serif" font-size="90" font-style="italic" fill="${ink}" fill-opacity="0.8">${esc(name[0] ?? '?')}</text>
  <text x="400" y="740" text-anchor="middle" font-family="Georgia, serif" font-size="44" fill="${ink}">${esc(name)}</text>
  <text x="400" y="786" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="8" fill="${ink}" fill-opacity="0.6">${esc(gender)}'S · NOVA ATELIER</text>
</svg>`;
}

function blogSvg({ title, slug }) {
  const [bg, mid, ink] = PALETTES[hash(`blog-${slug}`) % PALETTES.length];
  const words = title.split(' ').slice(0, 4);
  const lines = words.map((w, i) =>
    `<text x="60" y="${380 + i * 74}" font-family="Georgia, serif" font-size="58" font-style="${i % 2 ? 'italic' : 'normal'}" fill="${ink}">${esc(w)}</text>`,
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" role="img" aria-label="${esc(title)}">
  <rect width="640" height="400" fill="${bg}"/>
  <circle cx="520" cy="80" r="150" fill="${mid}" fill-opacity="0.3"/>
  <circle cx="90" cy="360" r="110" fill="${mid}" fill-opacity="0.2"/>
  ${lines}
  <text x="60" y="360" font-family="Georgia, serif" font-size="18" letter-spacing="6" fill="${ink}" fill-opacity="0.6">THE JOURNAL · NOVA ATELIER</text>
</svg>`;
}

async function main() {
  const dirs = {
    products: path.join(ROOT, 'public/images/products'),
    brands: path.join(ROOT, 'public/images/brands'),
    categories: path.join(ROOT, 'public/images/categories'),
    blog: path.join(ROOT, 'public/images/blog'),
  };
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });

  const [products, brands, categories, posts] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true, slug: true, name: true, price: true, material: true,
        brand: { select: { name: true, slug: true } },
        variants: { select: { color: true } },
      },
    }),
    prisma.brand.findMany({ select: { name: true, slug: true } }),
    prisma.category.findMany({ select: { name: true, slug: true, genderTarget: true } }),
    prisma.blogPost.findMany({ select: { title: true, slug: true } }),
  ]);

  const COLORS = { black: '#111114', white: '#f8f8f5', ivory: '#f2ecdf', grey: '#9a9aa0', charcoal: '#3b3b40', beige: '#d8cbb4', camel: '#b98a55', brown: '#6f4c33', olive: '#6b6f4a', sage: '#a9b79e', navy: '#1f2a44', denim: '#42608a', burgundy: '#5c1f2b', red: '#a52a2a', pink: '#d9a1a8', blush: '#e8cfc6', lavender: '#b9aed2', mustard: '#c9a227', rust: '#a3502d', green: '#3f5c3f' };

  let svgCount = 0;
  let repaired = 0;

  for (const product of products) {
    const colorKey = product.variants.find((v) => v.color)?.color ?? 'black';
    const colorHex = COLORS[colorKey] ?? '#999';
    const primarySvg = productSvg({
      name: product.name,
      brand: product.brand.name,
      price: product.price,
      colorHex,
      slug: product.slug,
    });
    fs.writeFileSync(path.join(dirs.products, `${product.slug}.svg`), primarySvg);
    fs.writeFileSync(
      path.join(dirs.products, `${product.slug}-detail.svg`),
      productDetailSvg({ name: product.name, material: product.material, colorHex, slug: product.slug }),
    );
    svgCount += 2;

    // repair DB image rows whose .jpg is missing
    const jpgPath = path.join(dirs.products, `${product.slug}.jpg`);
    if (!fs.existsSync(jpgPath)) {
      const updated = await prisma.productImage.updateMany({
        where: { productId: product.id, url: `/images/products/${product.slug}.jpg` },
        data: { url: `/images/products/${product.slug}.svg` },
      });
      repaired += updated.count;
    }
  }

  for (const brand of brands) {
    fs.writeFileSync(path.join(dirs.brands, `${brand.slug}.svg`), brandSvg(brand));
    svgCount += 1;
  }
  for (const category of categories) {
    fs.writeFileSync(
      path.join(dirs.categories, `${category.genderTarget.toLowerCase()}-${category.slug}.svg`),
      categorySvg({ name: category.name, gender: category.genderTarget, slug: category.slug }),
    );
    svgCount += 1;
  }
  for (const post of posts) {
    fs.writeFileSync(path.join(dirs.blog, `${post.slug}.svg`), blogSvg(post));
    svgCount += 1;
  }

  console.log(`✓ wrote ${svgCount} SVGs · repaired ${repaired} DB image rows`);
  console.log(`  products with real photos: ${products.filter((p) => fs.existsSync(path.join(dirs.products, `${p.slug}.jpg`))).length}/${products.length}`);
}

main()
  .catch((e) => { console.error('SVG generation failed:', e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
