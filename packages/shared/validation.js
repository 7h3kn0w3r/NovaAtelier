/**
 * Nova Atelier — shared Zod validation schemas.
 * Used by the Express API (request validation) and the Next.js web app
 * (client-side form validation). Keep schemas framework-agnostic.
 */
import { z } from 'zod';
import {
  GENDER_TARGETS, INTERACTION_EVENTS, OCCASIONS, ORDER_STATUSES, PAYMENT_METHODS,
  RECOMMENDATION_FEEDBACK_EVENTS, RECOMMENDATION_SLOTS, REVIEW_STATUSES, SEASONS,
  STYLE_OPTIONS, USER_ROLES, COLOR_KEYS, SIZE_TYPES, COUPON_TYPES,
} from './constants.js';

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
  password,
});

export const loginSchema = z.object({
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1, 'Password is required').max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10).max(200),
  password,
});

export const updateProfileSchema = z.object({
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(30).optional(),
  marketingOptIn: z.boolean().optional(),
});

export const addressSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z.string().trim().min(6, 'Phone is required').max(30),
  line1: z.string().trim().min(4, 'Address line 1 is required').max(160),
  line2: z.string().trim().max(160).optional().or(z.literal('')),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().min(3, 'Postal code is required').max(20),
  country: z.string().trim().length(2, 'Use a 2-letter country code').toUpperCase(),
  isDefault: z.boolean().optional(),
});

/** Style quiz / preferences payload. All fields optional by design. */
export const preferencesSchema = z.object({
  styles: z.array(z.enum(STYLE_OPTIONS.map((s) => s.key))).max(8).optional(),
  colors: z.array(z.enum(COLOR_KEYS)).max(10).optional(),
  brands: z.array(z.string().max(80)).max(10).optional(),
  budgetMin: z.number().int().min(0).max(1_000_000).optional(),
  budgetMax: z.number().int().min(0).max(1_000_000).optional(),
  categories: z.array(z.string().max(80)).max(12).optional(),
  occasions: z.array(z.enum(OCCASIONS)).max(6).optional(),
  seasons: z.array(z.enum(SEASONS)).max(5).optional(),
  gender: z.enum(GENDER_TARGETS).optional(),
  sizes: z
    .array(
      z.object({
        type: z.enum(['TOPS', 'BOTTOMS', 'SHOES']),
        value: z.string().trim().min(1).max(10),
      }),
    )
    .max(12)
    .optional(),
});

export const cartItemSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
});

export const cartItemUpdateSchema = z.object({
  quantity: z.number().int().min(0).max(20),
});

/**
 * Simulated card details for the SIM_CARD payment method.
 * VALIDATION-ONLY: the API reads these to run the simulation and persists
 * nothing but the last four digits inside the transaction reference.
 */
export const simulatedCardSchema = z.object({
  number: z.string().trim().regex(/^\d{13,19}$/, 'Card number must be 13-19 digits'),
  name: z.string().trim().min(2, 'Name on card is required').max(80),
  expiry: z.string().trim().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Expiry must be MM/YY'),
  cvc: z.string().trim().regex(/^\d{3,4}$/, 'CVC must be 3-4 digits'),
});

export const checkoutSchema = z.object({
  addressId: z.string().optional(),
  address: addressSchema.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS),
  card: simulatedCardSchema.optional(),
  couponCode: z.string().trim().min(2).max(40).optional(),
  customerNotes: z.string().trim().max(500).optional(),
}).superRefine((data, ctx) => {
  if (data.paymentMethod === 'SIM_CARD' && !data.card) {
    ctx.addIssue({
      code: 'custom',
      path: ['card'],
      message: 'Card details are required for the simulated card payment',
    });
  }
});

export const couponValidateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  subtotal: z.number().int().min(0).max(1_000_000_00),
});

export const reviewSchema = z.object({
  productId: z.string().min(1),
  rating: z.number().int().min(1, 'Rating must be 1-5').max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10, 'Review must be at least 10 characters').max(2000),
});

export const interactionSchema = z.object({
  productId: z.string().min(1),
  eventType: z.enum(INTERACTION_EVENTS),
  source: z.string().max(60).optional(),
});

export const recommendationFeedbackSchema = z.object({
  logId: z.string().min(1),
  eventType: z.enum(RECOMMENDATION_FEEDBACK_EVENTS),
});

/* ----------------------------- admin ------------------------------ */

export const adminProductSchema = z.object({
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(5000),
  price: z.number().int().min(100, 'Price must be at least $1.00').max(10_000_00),
  compareAtPrice: z.number().int().min(0).max(10_000_00).nullable().optional(),
  brandId: z.string().min(1),
  genderTarget: z.enum(GENDER_TARGETS),
  material: z.string().trim().max(80).optional(),
  season: z.enum(SEASONS).optional(),
  occasion: z.enum(OCCASIONS).optional(),
  categoryIds: z.array(z.string()).min(1, 'Pick at least one category').max(5),
  styleIds: z.array(z.string()).max(5).default([]),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const adminVariantSchema = z.object({
  sku: z.string().trim().min(3).max(40),
  size: z.string().trim().max(10).optional(),
  color: z.enum(COLOR_KEYS).optional(),
  stock: z.number().int().min(0).max(10_000),
});

export const adminOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

export const adminReviewStatusSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
});

export const adminInventorySchema = z.object({
  stock: z.number().int().min(0).max(10_000),
});

export const adminUserSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
});

/** Plain schema (no refinements) so `.partial()` works for PATCH. */
export const adminCouponSchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Letters, numbers, - and _ only')
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(160).optional(),
  type: z.enum(COUPON_TYPES),
  value: z.number().int().min(1).max(10_000_00),
  minSubtotal: z.number().int().min(0).max(1_000_000_00).optional(),
  maxDiscount: z.number().int().min(1).max(1_000_000_00).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
  isActive: z.boolean().optional(),
});

/** Create-only refinement: percent coupons cannot exceed 100. */
export const adminCouponCreateSchema = adminCouponSchema.superRefine((data, ctx) => {
  if (data.type === 'PERCENT' && data.value > 100) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: 'Percent coupons cannot exceed 100' });
  }
});

/* ----------------------------- helpers ---------------------------- */

export function firstZodError(error) {
  const issue = error?.issues?.[0];
  if (!issue) return 'Invalid input';
  const path = issue.path?.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}
