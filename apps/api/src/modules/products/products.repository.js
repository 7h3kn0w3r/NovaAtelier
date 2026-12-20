/**
 * Product catalog data access: search, faceted filtering, sorting,
 * pagination. All listing queries load relations needed for cards in a
 * single query (no N+1).
 */
import { prisma } from '../../config/prisma.js';
import { SORT_OPTIONS } from '../../../../../packages/shared/constants.js';

function buildWhere(filters = {}) {
  const where = { isActive: true };

  if (filters.q) {
    const q = filters.q.trim();
    where.OR = [
      { name: { contains: q } },
      { description: { contains: q } },
      { brand: { name: { contains: q } } },
      { brand: { slug: { contains: q } } },
    ];
  }
  if (filters.gender) {
    // /men shows products linked to any MEN category (unisex products are
    // linked to both gender's category rows via ProductCategory)
    where.productCategories = { some: { category: { genderTarget: filters.gender } } };
  }
  if (filters.categoryId) {
    where.productCategories = where.productCategories
      ? { ...where.productCategories, some: { ...where.productCategories.some, categoryId: filters.categoryId } }
      : { some: { categoryId: filters.categoryId } };
  }
  if (filters.brandIds?.length) {
    where.brandId = { in: filters.brandIds };
  }
  if (filters.styleIds?.length) {
    where.productStyles = { some: { styleId: { in: filters.styleIds } } };
  }
  if (filters.colors?.length) {
    where.variants = { some: { color: { in: filters.colors } } };
  }
  if (filters.sizes?.length) {
    where.AND = [
      ...(where.AND ?? []),
      { variants: { some: { size: { in: filters.sizes } } } },
    ];
  }
  if (filters.priceMin != null || filters.priceMax != null) {
    where.price = {
      ...(filters.priceMin != null ? { gte: filters.priceMin } : {}),
      ...(filters.priceMax != null ? { lte: filters.priceMax } : {}),
    };
  }
  if (filters.inStockOnly) {
    where.AND = [...(where.AND ?? []), { variants: { some: { stock: { gt: 0 } } } }];
  }
  if (filters.featuredOnly) {
    where.isFeatured = true;
  }
  return where;
}

function buildOrderBy(sort) {
  switch (sort) {
    case 'price_asc': return [{ price: 'asc' }, { publishedAt: 'desc' }];
    case 'price_desc': return [{ price: 'desc' }, { publishedAt: 'desc' }];
    case 'popular': return [{ popularityScore: 'desc' }, { publishedAt: 'desc' }];
    case 'rating': return [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }];
    case 'newest':
    default: return [{ publishedAt: 'desc' }];
  }
}

const LIST_INCLUDE = {
  brand: { select: { id: true, name: true, slug: true } },
  images: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
  variants: { select: { id: true, color: true, size: true, stock: true } },
  productCategories: { select: { category: { select: { id: true, name: true, slug: true, genderTarget: true } } } },
  productStyles: { select: { style: { select: { id: true, name: true, slug: true } } } },
};

export function mapListProduct(p) {
  const totalStock = p.variants.reduce((a, v) => a + (v.stock ?? 0), 0);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    price: p.price,
    compareAtPrice: p.compareAtPrice ?? null,
    genderTarget: p.genderTarget,
    brand: p.brand,
    image: p.images[0]?.url ?? null,
    imageAlt: p.images[0]?.alt ?? p.name,
    colors: [...new Set(p.variants.map((v) => v.color).filter(Boolean))],
    sizes: [...new Set(p.variants.map((v) => v.size).filter(Boolean))],
    inStock: totalStock > 0,
    totalStock,
    ratingAvg: p.ratingCount > 0 ? Math.round(p.ratingAvg * 10) / 10 : null,
    ratingCount: p.ratingCount,
    categories: p.productCategories?.map((pc) => pc.category) ?? [],
    styles: p.productStyles?.map((ps) => ps.style) ?? [],
    material: p.material,
    season: p.season,
    occasion: p.occasion,
    isFeatured: p.isFeatured,
    isNew: (Date.now() - new Date(p.publishedAt).getTime()) / 86_400_000 <= 45,
  };
}

export async function listProducts({ filters, sort, skip, take }) {
  const safeSort = SORT_OPTIONS.includes(sort) ? sort : 'newest';
  const where = buildWhere(filters);
  const [total, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: LIST_INCLUDE,
      orderBy: buildOrderBy(safeSort),
      skip,
      take,
    }),
  ]);
  return { total, items: items.map(mapListProduct) };
}

export async function getProductBySlug(slug) {
  return prisma.product.findUnique({
    where: { slug },
    include: {
      brand: { select: { id: true, name: true, slug: true, description: true } },
      images: { orderBy: { sortOrder: 'asc' } },
      variants: { orderBy: [{ isDefault: 'desc' }, { color: 'asc' }, { size: 'asc' }] },
      productCategories: { select: { category: { select: { id: true, name: true, slug: true, genderTarget: true } } } },
      productStyles: { select: { style: { select: { id: true, name: true, slug: true } } } },
    },
  });
}

export async function getProductById(id) {
  return prisma.product.findUnique({
    where: { id },
    include: { variants: true },
  });
}

export async function listReviewsForProduct(productId, { skip, take, status = 'APPROVED' }) {
  const where = { productId, status };
  const [total, reviews] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
  ]);
  return {
    total,
    reviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      isVerifiedPurchase: r.isVerifiedPurchase,
      authorName: r.user?.name ?? 'Anonymous',
      createdAt: r.createdAt,
    })),
  };
}

/** Distinct filter facet values for catalog sidebars (scoped by gender). */
export async function getFilterOptions({ gender } = {}) {
  const genderFilter = gender ? { productCategories: { some: { category: { genderTarget: gender } } } } : {};
  const [brands, styles, categories, colorRows, sizeRows, priceAgg] = await Promise.all([
    prisma.brand.findMany({
      where: { isActive: true, products: { some: { isActive: true, ...genderFilter } } },
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
    }),
    prisma.style.findMany({
      where: { productStyles: { some: { product: { isActive: true, ...genderFilter } } } },
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
    }),
    prisma.category.findMany({
      where: { isActive: true, ...(gender ? { genderTarget: gender } : {}) },
      select: { id: true, name: true, slug: true, genderTarget: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.productVariant.findMany({
      where: { product: { isActive: true, ...genderFilter } },
      select: { color: true },
      distinct: ['color'],
    }),
    prisma.productVariant.findMany({
      where: { product: { isActive: true, ...genderFilter }, size: { not: null } },
      select: { size: true },
      distinct: ['size'],
    }),
    prisma.product.aggregate({
      where: { isActive: true, ...genderFilter },
      _min: { price: true },
      _max: { price: true },
    }),
  ]);
  return {
    brands,
    styles,
    categories,
    colors: colorRows.map((c) => c.color).filter(Boolean).sort(),
    sizes: sizeRows.map((s) => s.size).filter(Boolean),
    priceRange: { min: priceAgg._min.price ?? 0, max: priceAgg._max.price ?? 0 },
  };
}

export async function listFeaturedProducts(take = 8, gender) {
  const items = await prisma.product.findMany({
    where: { isActive: true, isFeatured: true, ...(gender ? { productCategories: { some: { category: { genderTarget: gender } } } } : {}) },
    include: LIST_INCLUDE,
    orderBy: { popularityScore: 'desc' },
    take,
  });
  return items.map(mapListProduct);
}

export async function listProductsByIds(ids) {
  if (!ids.length) return [];
  const items = await prisma.product.findMany({
    where: { id: { in: ids }, isActive: true },
    include: LIST_INCLUDE,
  });
  return items.map(mapListProduct);
}
