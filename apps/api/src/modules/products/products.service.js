/** Product catalog service: filter parsing, slug resolution, SEO fields. */
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { errors } from '../../utils/http.js';
import { cache } from '../../config/cache.js';
import { GENDER_TARGETS, SORT_OPTIONS, COLOR_KEYS } from '../../../../../packages/shared/constants.js';
import * as repo from './products.repository.js';

const commaList = z.string().trim().min(1).transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean));

export const productQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  gender: z.enum(GENDER_TARGETS).optional(),
  category: z.string().trim().max(80).optional(), // category slug (combined with gender)
  brand: commaList.optional(), // brand slugs
  style: commaList.optional(), // style slugs
  color: commaList.optional(),
  size: commaList.optional(),
  priceMin: z.coerce.number().int().min(0).max(1_000_000).optional(),
  priceMax: z.coerce.number().int().min(0).max(1_000_000).optional(),
  sort: z.enum(SORT_OPTIONS).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(48).optional(),
  inStock: z.enum(['true', 'false', '1', '0']).optional(),
  featured: z.enum(['true', '1']).optional(),
});

export async function listProducts(query = {}) {
  const parsed = productQuerySchema.parse(query);
  const {
    q, gender, category, brand, style, color, size, priceMin, priceMax,
    sort = 'newest', page = 1, pageSize = 12, inStock, featured,
  } = parsed;

  // resolve slugs to ids (categories & brands & styles)
  const [brandRows, styleRows] = await Promise.all([
    brand?.length ? prisma.brand.findMany({ where: { slug: { in: brand } }, select: { id: true } }) : [],
    style?.length ? prisma.style.findMany({ where: { slug: { in: style } }, select: { id: true } }) : [],
  ]);

  let categoryId = null;
  let resolvedCategory = null;
  if (category) {
    resolvedCategory = await prisma.category.findFirst({
      where: { slug: category, ...(gender ? { genderTarget: gender } : {}) },
    });
    if (!resolvedCategory) throw errors.notFound(`Category "${category}" not found`);
    categoryId = resolvedCategory.id;
  }

  const colors = (color ?? []).filter((c) => COLOR_KEYS.includes(c));
  const filters = {
    q,
    gender,
    categoryId,
    brandIds: brandRows.map((b) => b.id),
    styleIds: styleRows.map((s) => s.id),
    colors,
    sizes: size ?? [],
    priceMin,
    priceMax,
    inStockOnly: inStock === 'true' || inStock === '1',
    featuredOnly: featured === 'true' || featured === '1',
  };

  const result = await repo.listProducts({
    filters,
    sort,
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    ...result,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    resolvedCategory,
    appliedFilters: { q, gender, category, brand, style, color: colors, size, priceMin, priceMax, sort, inStock: filters.inStockOnly },
  };
}

export async function getProductDetail(slug) {
  const product = await repo.getProductBySlug(slug);
  if (!product || !product.isActive) throw errors.notFound('Product not found');

  const [reviews, yourReview] = await Promise.all([
    repo.listReviewsForProduct(product.id, { skip: 0, take: 6 }),
    null,
  ]);

  const variants = product.variants.map((v) => ({
    id: v.id,
    sku: v.sku,
    size: v.size,
    color: v.color,
    stock: v.stock,
    isDefault: v.isDefault,
  }));

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: product.price,
    compareAtPrice: product.compareAtPrice ?? null,
    genderTarget: product.genderTarget,
    material: product.material,
    season: product.season,
    occasion: product.occasion,
    brand: product.brand,
    images: product.images.map((img) => ({ url: img.url, alt: img.alt, color: img.color })),
    variants,
    colors: [...new Set(variants.map((v) => v.color).filter(Boolean))],
    sizes: [...new Set(variants.map((v) => v.size).filter(Boolean))],
    categories: product.productCategories.map((pc) => pc.category),
    styles: product.productStyles.map((ps) => ps.style),
    ratingAvg: product.ratingCount > 0 ? Math.round(product.ratingAvg * 10) / 10 : null,
    ratingCount: product.ratingCount,
    inStock: variants.some((v) => v.stock > 0),
    totalStock: variants.reduce((a, v) => a + v.stock, 0),
    isNew: (Date.now() - new Date(product.publishedAt).getTime()) / 86_400_000 <= 45,
    publishedAt: product.publishedAt,
    reviews: {
      total: reviews.total,
      items: reviews.reviews,
    },
  };
}

export async function getProductReviews(slug, { page = 1, pageSize = 8 }) {
  const product = await prisma.product.findUnique({ where: { slug }, select: { id: true, isActive: true } });
  if (!product || !product.isActive) throw errors.notFound('Product not found');
  const { total, reviews } = await repo.listReviewsForProduct(product.id, {
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { total, items: reviews, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getFilterOptions(query = {}) {
  const gender = GENDER_TARGETS.includes(query.gender) ? query.gender : undefined;
  return cache.wrap(`filters:${gender ?? 'all'}`, 300, () => repo.getFilterOptions({ gender }));
}

export async function listFeatured(take = 8, gender) {
  return repo.listFeaturedProducts(take, gender);
}

export async function getProductsByIds(ids) {
  return repo.listProductsByIds(ids);
}
