/**
 * Context-aware scoring.
 *
 * Considers: season, occasion, budget, preferred gender section,
 * available sizes and stock — plus a user-selected shopping context
 * (e.g. "evening looks under $150"). Only applicable components count;
 * missing context renormalises instead of zeroing (never punish unknowns).
 */

const SEASON_ORDER = ['SPRING', 'SUMMER', 'FALL', 'WINTER'];

function seasonAdjacent(a, b) {
  if (!a || !b || a === 'ALL' || b === 'ALL') return false;
  const d = Math.abs(SEASON_ORDER.indexOf(a) - SEASON_ORDER.indexOf(b));
  return d === 1 || d === 3; // wrap-around (WINTER<->SPRING)
}

/**
 * @param {object} product - { season, occasion, genderTarget, price, variants: [{size, color, stock}] }
 * @param {object} context - { season, occasion, budgetMin, budgetMax, gender, sizes: Set, now }
 * @returns {{ score: number, factors: string[] }} score 0-100
 */
export function contextScore(product, context = {}) {
  const factors = [];
  const parts = [];

  // --- season -----------------------------------------------------
  if (context.season && product.season) {
    if (product.season === 'ALL') {
      parts.push([0.25, 0.8]);
      factors.push('works year-round');
    } else if (product.season === context.season) {
      parts.push([0.25, 1]);
      factors.push(`in season for ${context.season.toLowerCase()}`);
    } else if (seasonAdjacent(product.season, context.season)) {
      parts.push([0.25, 0.45]);
    } else {
      parts.push([0.25, 0.1]);
    }
  }

  // --- occasion ---------------------------------------------------
  if (context.occasion && product.occasion) {
    if (product.occasion === context.occasion) {
      parts.push([0.2, 1]);
      factors.push(`right for ${context.occasion.toLowerCase()} wear`);
    } else {
      parts.push([0.2, 0.35]);
    }
  }

  // --- budget -----------------------------------------------------
  if (context.budgetMax != null) {
    if (product.price <= context.budgetMax) {
      const fit = context.budgetMin != null && product.price < context.budgetMin ? 0.7 : 1;
      parts.push([0.2, fit]);
      if (fit === 1) factors.push('within your budget');
    } else {
      const over = (product.price - context.budgetMax) / context.budgetMax;
      parts.push([0.2, Math.max(0, 0.5 - over)]); // slight overshoot tolerated
    }
  }

  // --- gender section ---------------------------------------------
  if (context.gender) {
    const fit = product.genderTarget === 'UNISEX' || product.genderTarget === context.gender ? 1 : 0.3;
    parts.push([0.15, fit]);
    if (fit === 1 && product.genderTarget !== 'UNISEX') factors.push(`from your ${context.gender.toLowerCase()}'s edit`);
  }

  // --- size availability -------------------------------------------
  if (context.sizes && context.sizes.size > 0 && (product.variants?.length ?? 0) > 0) {
    const inStockVariants = product.variants.filter((v) => v.stock > 0);
    const matching = inStockVariants.filter((v) => v.size && context.sizes.has(v.size));
    const hasOneSize = inStockVariants.some((v) => !v.size);
    if (matching.length > 0) {
      parts.push([0.2, 1]);
      factors.push('available in your size');
    } else if (hasOneSize) {
      parts.push([0.2, 0.8]);
    } else {
      parts.push([0.2, 0.2]);
    }
  }

  if (parts.length === 0) {
    return { score: 50, factors }; // neutral when no context applies
  }
  const wTotal = parts.reduce((a, [w]) => a + w, 0);
  const score = 100 * (parts.reduce((a, [w, v]) => a + w * v, 0) / wTotal);
  return { score, factors };
}

/** Current season derived from a date (meteorological seasons, northern hemisphere). */
export function seasonForDate(date = new Date()) {
  const m = date.getMonth();
  if (m >= 2 && m <= 4) return 'SPRING';
  if (m >= 5 && m <= 7) return 'SUMMER';
  if (m >= 8 && m <= 10) return 'FALL';
  return 'WINTER';
}
