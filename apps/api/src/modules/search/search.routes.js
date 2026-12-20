/** Search module: full product search + typeahead suggestions. */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok } from '../../utils/http.js';
import { listProducts } from '../products/products.service.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const q = (req.query.q ?? '').toString().trim();
  if (!q) return ok(res, [], { query: q, hint: 'Provide ?q= search term' });
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(48, Math.max(1, Number.parseInt(req.query.pageSize ?? '12', 10) || 12));
  const result = await listProducts({ ...req.query, q, page, pageSize, sort: req.query.sort ?? 'popular' });
  return ok(res, result.items, { total: result.total, page, pageSize, totalPages: result.totalPages, query: q });
}));

router.get('/suggest', asyncHandler(async (req, res) => {
  const q = (req.query.q ?? '').toString().trim();
  if (q.length < 2) return ok(res, { products: [], brands: [], categories: [] });

  const [products, brands, categories] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, name: { contains: q } },
      select: { name: true, slug: true, price: true, images: { where: { isPrimary: true }, select: { url: true }, take: 1 } },
      orderBy: { popularityScore: 'desc' },
      take: 6,
    }),
    prisma.brand.findMany({ where: { isActive: true, name: { contains: q } }, select: { name: true, slug: true }, take: 3 }),
    prisma.category.findMany({ where: { isActive: true, name: { contains: q } }, select: { name: true, slug: true, genderTarget: true }, take: 3 }),
  ]);

  return ok(res, {
    products: products.map((p) => ({ name: p.name, slug: p.slug, price: p.price, image: p.images[0]?.url ?? null })),
    brands,
    categories,
  });
}));

export const searchRoutes = router;
