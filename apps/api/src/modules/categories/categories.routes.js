/** Categories module: routes, controller, service, repository (compact). */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { GENDER_TARGETS } from '../../../../../packages/shared/constants.js';

async function listCategories({ gender } = {}) {
  const where = { isActive: true, ...(gender ? { genderTarget: gender } : {}) };
  const [rows, counts] = await Promise.all([
    prisma.category.findMany({ where, orderBy: [{ genderTarget: 'asc' }, { sortOrder: 'asc' }] }),
    prisma.productCategory.groupBy({ by: ['categoryId'], where: { product: { isActive: true } }, _count: { _all: true } }),
  ]);
  const countMap = new Map(counts.map((c) => [c.categoryId, c._count._all]));
  return rows.map((c) => ({
    id: c.id, name: c.name, slug: c.slug, genderTarget: c.genderTarget,
    description: c.description, imageUrl: c.imageUrl, productCount: countMap.get(c.id) ?? 0,
  }));
}

async function getCategory(slug, gender) {
  const category = await prisma.category.findFirst({
    where: { slug, ...(gender ? { genderTarget: gender } : {}) },
  });
  if (!category || !category.isActive) throw errors.notFound('Category not found');
  return category;
}

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const gender = GENDER_TARGETS.includes(req.query.gender) ? req.query.gender : undefined;
  return ok(res, await listCategories({ gender }));
}));

router.get('/:slug', asyncHandler(async (req, res) => {
  const gender = GENDER_TARGETS.includes(req.query.gender) ? req.query.gender : undefined;
  const category = await getCategory(req.params.slug, gender);
  return ok(res, category);
}));

export const categoryRoutes = router;
export { listCategories, getCategory };
