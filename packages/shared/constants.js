/**
 * Nova Atelier — shared domain constants.
 * Single source of truth used by the Express API and the Next.js web app.
 * NOTE: values here mirror database CHECK constraints and Prisma schema strings.
 */

export const STORE = {
  NAME: 'Nova Atelier',
  TAGLINE: 'Considered fashion for men, women and everything between.',
  DEFAULT_CURRENCY: 'USD',
};

/* ------------------------------------------------------------------ */
/* Users & auth                                                        */
/* ------------------------------------------------------------------ */

export const USER_ROLES = ['CUSTOMER', 'ADMIN'];

export const SESSION_COOKIE = 'na_session';
export const CSRF_COOKIE = 'na_csrf';
export const GUEST_COOKIE = 'na_guest';

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export const GENDER_TARGETS = ['MEN', 'WOMEN', 'UNISEX'];

export const SEASONS = ['ALL', 'SPRING', 'SUMMER', 'FALL', 'WINTER'];

export const OCCASIONS = ['EVERYDAY', 'WORK', 'EVENING', 'OUTDOOR', 'SPORT', 'SPECIAL'];

export const STYLE_OPTIONS = [
  { key: 'streetwear', label: 'Streetwear', description: 'Bold graphics, relaxed fits, sneaker-first' },
  { key: 'casual', label: 'Casual', description: 'Easy everyday pieces' },
  { key: 'minimalist', label: 'Minimalist', description: 'Clean lines, neutral palette' },
  { key: 'formal', label: 'Formal', description: 'Tailoring and occasion wear' },
  { key: 'sporty', label: 'Sporty', description: 'Performance-inspired athleisure' },
  { key: 'vintage', label: 'Vintage', description: 'Retro cuts and heritage fabrics' },
  { key: 'smart-casual', label: 'Smart Casual', description: 'Polished but relaxed' },
  { key: 'luxury', label: 'Luxury', description: 'Premium materials, statement pieces' },
];

/**
 * Canonical color vocabulary. `key` is stored on variants / preferences,
 * `hex` is used for swatches, `name` for display.
 */
export const COLORS = [
  { key: 'black', name: 'Black', hex: '#111114' },
  { key: 'white', name: 'White', hex: '#f8f8f5' },
  { key: 'ivory', name: 'Ivory', hex: '#f2ecdf' },
  { key: 'grey', name: 'Grey', hex: '#9a9aa0' },
  { key: 'charcoal', name: 'Charcoal', hex: '#3b3b40' },
  { key: 'beige', name: 'Beige', hex: '#d8cbb4' },
  { key: 'camel', name: 'Camel', hex: '#b98a55' },
  { key: 'brown', name: 'Brown', hex: '#6f4c33' },
  { key: 'olive', name: 'Olive', hex: '#6b6f4a' },
  { key: 'sage', name: 'Sage', hex: '#a9b79e' },
  { key: 'navy', name: 'Navy', hex: '#1f2a44' },
  { key: 'denim', name: 'Denim', hex: '#42608a' },
  { key: 'burgundy', name: 'Burgundy', hex: '#5c1f2b' },
  { key: 'red', name: 'Red', hex: '#a52a2a' },
  { key: 'pink', name: 'Pink', hex: '#d9a1a8' },
  { key: 'blush', name: 'Blush', hex: '#e8cfc6' },
  { key: 'lavender', name: 'Lavender', hex: '#b9aed2' },
  { key: 'mustard', name: 'Mustard', hex: '#c9a227' },
  { key: 'rust', name: 'Rust', hex: '#a3502d' },
  { key: 'green', name: 'Green', hex: '#3f5c3f' },
];

export const COLOR_KEYS = COLORS.map((c) => c.key);

export function colorMeta(key) {
  return COLORS.find((c) => c.key === key) ?? { key, name: key, hex: '#ccc' };
}

/* ------------------------------------------------------------------ */
/* Sizes                                                               */
/* ------------------------------------------------------------------ */

export const SIZE_TYPES = {
  TOPS: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  BOTTOMS: ['28', '30', '32', '34', '36', '38'],
  SHOES: ['38', '39', '40', '41', '42', '43', '44'],
  ONE_SIZE: ['ONE_SIZE'],
};

export const MATERIAL_OPTIONS = [
  'Organic Cotton', 'Cotton', 'Linen', 'Wool', 'Merino Wool', 'Cashmere',
  'Denim', 'Leather', 'Vegan Leather', 'Silk', 'Satin', 'Recycled Polyester',
  'Tencel', 'Velvet', 'Suede', 'Canvas',
];

/* ------------------------------------------------------------------ */
/* Commerce                                                            */
/* ------------------------------------------------------------------ */

export const ORDER_STATUSES = [
  'PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED',
];

/** Orders in these states are historically final (no editing of lines). */
export const ORDER_CANCELLABLE = ['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING'];

/**
 * Payment methods.
 *  COD      — cash on delivery; Payment stays PENDING until the admin marks
 *             the order DELIVERED (payment captured on delivery).
 *  SIM_CARD — clearly-labeled SIMULATED online card payment. No real
 *             gateway, no real money, no PAN/CVV persistence. Deterministic
 *             test-card behaviour (see SIM_CARD_TEST_CARDS below), modelled
 *             after Stripe's public test-card convention.
 */
export const PAYMENT_METHODS = ['COD', 'SIM_CARD'];
export const PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'];

/** Deterministic behaviour of the simulated card processor (never a real BIN). */
export const SIM_CARD_TEST_CARDS = {
  approved: '4242424242424242',   // always succeeds (like Stripe's classic test card)
  declined: '4000000000000002',  // always declined (card_declined)
  insufficient: '4000000000009995', // declined (insufficient_funds)
};

/** Card numbers matching these suffixes decline — used by the sim processor. */
export const SIM_CARD_DECLINE_SUFFIXES = ['0002', '9995', '0069'];

/** Revenue is only counted from payments in these statuses. */
export const REVENUE_PAYMENT_STATUSES = ['PAID'];

export const CART_STATUSES = ['ACTIVE', 'CONVERTED', 'ABANDONED'];

/** A cart with no activity for this long counts as "abandoned" in reports. */
export const ABANDONED_CART_HOURS = 24;
/** Carts inactive longer than this can be swept to status ABANDONED. */
export const CART_SWEEP_DAYS = 7;

/* ------------------------------------------------------------------ */
/* Shipping & coupons (single source of truth for web + API)           */
/* ------------------------------------------------------------------ */

/** Free standard shipping at/above this subtotal (cents). */
export const FREE_SHIPPING_THRESHOLD_CENTS = 15000;
/** Flat standard shipping fee (cents) below the free threshold. */
export const FLAT_SHIPPING_CENTS = 800;

export const COUPON_TYPES = ['PERCENT', 'FIXED'];

export const REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

/* ------------------------------------------------------------------ */
/* Recommendation engine                                               */
/* ------------------------------------------------------------------ */

export const INTERACTION_EVENTS = [
  'VIEW', 'CLICK', 'WISHLIST_ADD', 'WISHLIST_REMOVE',
  'CART_ADD', 'CART_REMOVE', 'PURCHASE', 'DISLIKE',
];

/**
 * Signal weights for implicit feedback (config spec: view 1, click 2,
 * wishlist 4, cart 5, purchase 8, dislike -5). Removes apply a mild
 * negative correction so the profile can adapt.
 */
export const INTERACTION_WEIGHTS = {
  VIEW: 1,
  CLICK: 2,
  WISHLIST_ADD: 4,
  WISHLIST_REMOVE: -1,
  CART_ADD: 5,
  CART_REMOVE: -1,
  PURCHASE: 8,
  DISLIKE: -5,
};

export const RECOMMENDATION_SLOTS = [
  'for_you',            // personalized homepage / account feed
  'similar',            // product detail: similar products
  'complete_the_look',  // product detail: complete the look
  'trending',           // trending now
  'frequently_bought',  // frequently bought together
  'new_arrivals',       // new arrivals rail
  'recently_viewed',    // recently viewed rail
  'homepage',           // generic homepage rail fallback
];

export const RECOMMENDATION_FEEDBACK_EVENTS = [
  'CLICK', 'WISHLIST_ADD', 'CART_ADD', 'PURCHASE', 'DISLIKE',
];

/**
 * Default hybrid fusion weights (must sum to 1). Overridable via the
 * RECOMMENDER_WEIGHTS JSON environment variable on the API.
 */
export const DEFAULT_HYBRID_WEIGHTS = {
  content: 0.40,
  collaborative: 0.30,
  context: 0.20,
  popularity: 0.10,
};

/** MMR diversity tuning (0 = pure diversity, 1 = pure relevance). */
export const DIVERSITY_LAMBDA = 0.72;
/** Max share of one category inside a single recommendation list. */
export const CATEGORY_CAP_RATIO = 0.4;
/** Epsilon-greedy exploration share for cold-start / new-product discovery. */
export const EXPLORATION_RATIO = 0.12;

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export const SORT_OPTIONS = ['newest', 'price_asc', 'price_desc', 'popular', 'rating'];

export const PAGE_SIZE_DEFAULT = 12;
export const PAGE_SIZE_MAX = 48;

export const ORDER_NUMBER_PREFIX = 'NA';

/** Format an integer amount of minor units (cents) for display. */
export function formatMoney(amountMinor, currency = STORE.DEFAULT_CURRENCY, locale = 'en-US') {
  const value = (amountMinor ?? 0) / 100;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}
