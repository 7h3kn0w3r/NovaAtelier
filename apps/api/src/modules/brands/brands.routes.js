/** Brands module: routes, controller, service, repository (compact). */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { mapListProduct } from '../products/products.repository.js';

async function listBrands({ featuredOnly } = {}) {
  const where = { isActive: true, ...(featuredOnly ? { isFeatured: true } : {}) };
  const rows = await prisma.brand.findMany({ where, orderBy: { name: 'asc' } });
  const counts = await prisma.product.groupBy({ by: ['brandId'], where: { isActive: true }, _count: { _all: true } });
  const countMap = new Map(counts.map((c) => [c.brandId, c._count._all]));
  return rows.map((b) => ({
    id: b.id, name: b.name, slug: b.slug, description: b.description,
    logoUrl: b.logoUrl, country: b.country, isFeatured: b.isFeatured,
    productCount: countMap.get(b.id) ?? 0,
  }));
}

async function getBrandWithProducts(slug, { page = 1, pageSize = 12 }) {
  const brand = await prisma.brand.findUnique({ where: { slug } });
  if (!brand || !brand.isActive) throw errors.notFound('Brand not found');
  const where = { isActive: true, brandId: brand.id };
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: { popularityScore: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        brand: { select: { id: true, name: true, slug: true } },
        images: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
        variants: { select: { color: true, size: true, stock: true } },
        productCategories: { select: { category: { select: { id: true, name: true, slug: true, genderTarget: true } } } },
        productStyles: { select: { style: { select: { id: true, name: true, slug: true } } } },
      },
    }),
  ]);
  return {
    brand: {
      id: brand.id, name: brand.name, slug: brand.slug, description: brand.description,
      logoUrl: brand.logoUrl, country: brand.country, isFeatured: brand.isFeatured,
    },
    products: products.map(mapListProduct),
    pagination: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const featuredOnly = req.query.featured === 'true' || req.query.featured === '1';
  return ok(res, await listBrands({ featuredOnly }));
}));

router.get('/:slug', asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(24, Math.max(1, Number.parseInt(req.query.pageSize ?? '12', 10) || 12));
  const { brand, products, pagination } = await getBrandWithProducts(req.params.slug, { page, pageSize });
  return ok(res, { brand, products }, { pagination });
}));

export const brandRoutes = router;
export { listBrands, getBrandWithProducts };
