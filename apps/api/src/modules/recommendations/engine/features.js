/**
 * Content-based feature extraction.
 *
 * A product becomes a sparse "tag" vector over a shared vocabulary:
 *   cat:<categoryId>, style:<styleId>, brand:<brandId>, color:<colorKey>,
 *   material:<material>, occasion:<occasion>, season:<season>
 * plus scalar facets: gender, price (cents), priceBucket.
 *
 * IDF weights make common categories (e.g. every product is "casual")
 * count less than distinctive ones, so similarity reflects real taste.
 */

export function priceBucket(cents) {
  if (cents <= 3500) return 'budget';
  if (cents <= 9000) return 'mid';
  if (cents <= 18000) return 'premium';
  if (cents <= 30000) return 'high';
  return 'luxury';
}

const BUCKET_ORDER = ['budget', 'mid', 'premium', 'high', 'luxury'];

/**
 * @param {object} product - with resolved relations:
 *   { id, price, genderTarget, material, season, occasion,
 *     productCategories: [{ category: { id } }],
 *     productStyles: [{ style: { id } }],
 *     brandId, variants: [{ color }] }
 * @returns {{ tags: string[], gender: string, price: number, bucket: string }}
 */
export function productFeatureVector(product) {
  const tags = new Set();
  for (const pc of product.productCategories ?? []) {
    if (pc.category) tags.add(`cat:${pc.category.id}`);
    else if (pc.categoryId) tags.add(`cat:${pc.categoryId}`);
  }
  for (const ps of product.productStyles ?? []) {
    if (ps.style) tags.add(`style:${ps.style.id}`);
    else if (ps.styleId) tags.add(`style:${ps.styleId}`);
  }
  if (product.brandId) tags.add(`brand:${product.brandId}`);
  for (const v of product.variants ?? []) {
    if (v.color) tags.add(`color:${v.color}`);
  }
  if (product.material) tags.add(`material:${product.material}`);
  if (product.occasion) tags.add(`occasion:${product.occasion}`);
  if (product.season && product.season !== 'ALL') tags.add(`season:${product.season}`);
  return {
    tags: [...tags],
    gender: product.genderTarget,
    price: product.price,
    bucket: priceBucket(product.price),
  };
}

/**
 * Build the catalog index: feature vectors + IDF per tag.
 * @param {Array} products - products with relations resolved
 */
export function buildCatalogIndex(products) {
  const vectors = new Map();
  const tagDocFreq = new Map();
  for (const p of products) {
    const vec = productFeatureVector(p);
    vectors.set(p.id, vec);
    for (const tag of vec.tags) {
      tagDocFreq.set(tag, (tagDocFreq.get(tag) ?? 0) + 1);
    }
  }
  const n = Math.max(1, products.length);
  const idf = new Map();
  for (const [tag, df] of tagDocFreq) {
    idf.set(tag, Math.log((n + 1) / (df + 1)) + 1); // smoothed, >= 1
  }
  return { size: n, vectors, idf, tagDocFreq };
}

/** Map a user-facing tag back to a human label (for explanations). */
export function tagLabel(tag, catalog) {
  const [kind, value] = tag.split(':');
  switch (kind) {
    case 'cat': {
      const cat = catalog.categoriesById?.get(value);
      return cat ? cat.name : 'your favourite categories';
    }
    case 'style': {
      const style = catalog.stylesById?.get(value);
      return style ? style.name.toLowerCase() : 'your preferred styles';
    }
    case 'brand': {
      const brand = catalog.brandsById?.get(value);
      return brand ? brand.name : 'brands you love';
    }
    case 'color': return `your preferred colour (${value})`;
    case 'material': return `${value} pieces`;
    case 'occasion': return `your ${value.toLowerCase()} wardrobe`;
    case 'season': return `your ${value.toLowerCase()} picks`;
    default: return 'your taste profile';
  }
}

/** Soft price-bucket proximity: 1 same, 0.5 adjacent, 0 far. */
export function bucketProximity(bucketA, bucketB) {
  if (bucketA === bucketB) return 1;
  const d = Math.abs(BUCKET_ORDER.indexOf(bucketA) - BUCKET_ORDER.indexOf(bucketB));
  return d === 1 ? 0.5 : 0;
}
