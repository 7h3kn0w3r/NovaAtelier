/**
 * Generates AI fashion photography for key products + hero banner.
 * Uses z-ai-web-dev-sdk (backend only) + sharp for JPEG optimisation.
 * Products without a generated photo fall back to elegant SVG placeholders
 * (see ensure-svg-placeholders.mjs) — no broken image URLs, ever.
 *
 * Run: node scripts/generate-product-images.mjs
 */
import ZAI from 'z-ai-web-dev-sdk';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, '../public/images');
const PRODUCTS_DIR = path.join(OUT_DIR, 'products');

const STYLE = 'premium fashion editorial e-commerce photography, soft neutral warm-grey studio background, professional studio lighting, centered composition, high quality, detailed, no text, no watermark';

const shots = [
  // [slug, prompt, size]
  ['hero', 'Wide editorial fashion campaign photograph: two models standing back to back, one in an oversized black hoodie and cargo pants, one in an elegant camel wool coat and silk slip dress, minimalist concrete gallery space, cinematic soft light, luxury magazine aesthetic', '1440x768'],
  ['boxy-graphic-hoodie', 'Male model wearing a boxy heavyweight olive-green hoodie with small chest print, relaxed fit, street style', '864x1152'],
  ['heavyweight-logo-tee', 'Male model wearing a plain heavyweight white boxy t-shirt with small embroidered chest logo', '864x1152'],
  ['varsity-bomber-jacket', 'Male model wearing a black melton wool varsity bomber jacket with leather sleeves and chenille patches', '864x1152'],
  ['merino-crew-sweater', 'Male model wearing a camel merino wool crewneck sweater, minimalist styling, pleated charcoal trousers', '864x1152'],
  ['oxford-shirt', 'Male model wearing a crisp white oxford shirt with relaxed collar, minimal styling', '864x1152'],
  ['wool-suit-blazer', 'Male model wearing a navy half-canvassed wool suit blazer, sharp tailoring, formal editorial', '864x1152'],
  ['selvedge-denim-jean', 'Lower-body shot of male model wearing raw selvedge dark indigo straight-leg jeans with white sneakers', '864x1152'],
  ['suede-chelsea-boot', 'Still life product photography of brown suede chelsea boots with leather sole, side angle', '864x1152'],
  ['runway-trainer', 'Still life product photography of white full-grain leather retro running sneakers with gum sole, three-quarter angle', '864x1152'],
  ['cargo-utility-pant', 'Lower-body shot of male model wearing charcoal ripstop cargo utility pants', '864x1152'],
  ['cropped-graphic-hoodie', 'Female model wearing a cropped black hoodie with small back print, high-waisted jeans, street style', '864x1152'],
  ['puffer-cropped-jacket', 'Female model wearing a cropped matte black puffer jacket with high collar', '864x1152'],
  ['column-midi-dress', 'Female model wearing a black column midi dress, clean single line silhouette, minimalist editorial', '864x1152'],
  ['bias-slip-dress', 'Female model wearing a burgundy sand-washed silk bias slip dress, elegant drape, evening editorial', '864x1152'],
  ['silk-blouse', 'Female model wearing a blush silk charmeuse blouse with soft point collar', '864x1152'],
  ['pleated-midi-skirt', 'Female model wearing a sage knife-pleated satin midi skirt with cream knit top', '864x1152'],
  ['quilted-shoulder-bag', 'Still life product photography of a black diamond-quilted lambskin shoulder bag with gold chain strap', '864x1152'],
  ['slingback-heel', 'Still life product photography of black leather slingback heels with sculpted 65mm heel', '864x1152'],
  ['cropped-tweed-jacket', 'Female model wearing an ivory boucle tweed cropped jacket with horn buttons', '864x1152'],
  ['court-sneaker-women', 'Still life product photography of clean white leather court sneakers with gum vulcanised sole, pair angled', '864x1152'],
  ['shearling-aviator-jacket', 'Female model wearing a cognac leather shearling aviator flight jacket with rolled wool collar', '864x1152'],
  ['longline-wool-coat', 'Female model wearing a camel double-faced wool longline coat, architectural minimal styling', '864x1152'],
  ['everyday-runner', 'Still life product photography of white engineered mesh neutral running trainers, pair three-quarter view', '864x1152'],
  ['wool-overshirt', 'Male model wearing a charcoal brushed wool flannel overshirt shirt-jacket with chest pockets', '864x1152'],
  ['wax-trucker-jacket', 'Male model wearing an olive waxed cotton trucker jacket with corduroy collar', '864x1152'],
  ['floral-prairie-dress', 'Female model wearing a blush floral voile prairie dress with smocked cuffs, natural light', '864x1152'],
];

async function main() {
  fs.mkdirSync(PRODUCTS_DIR, { recursive: true });
  const zai = await ZAI.create();
  let ok = 0;
  let failed = 0;

  for (const [slug, prompt, size] of shots) {
    const isHero = slug === 'hero';
    const outPath = isHero ? path.join(OUT_DIR, 'hero.jpg') : path.join(PRODUCTS_DIR, `${slug}.jpg`);
    if (fs.existsSync(outPath)) {
      console.log(`↷ exists: ${slug}`);
      continue;
    }
    try {
      const response = await zai.images.generations.create({
        prompt: `${prompt}, ${STYLE}`,
        size,
      });
      const base64 = response?.data?.[0]?.base64;
      if (!base64) throw new Error('empty response');
      const buffer = Buffer.from(base64, 'base64');
      await sharp(buffer)
        .resize({ width: isHero ? 1440 : 880, withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(outPath);
      ok += 1;
      console.log(`✓ ${slug} -> ${path.basename(outPath)} (${(fs.statSync(outPath).size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      failed += 1;
      console.error(`✗ ${slug}: ${err.message}`);
    }
  }
  console.log(`Done. generated=${ok} failed=${failed} skipped=existing`);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
