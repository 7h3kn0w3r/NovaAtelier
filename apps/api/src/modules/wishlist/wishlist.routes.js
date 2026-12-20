/** Wishlist module — add/remove with interaction tracking. */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { requireAuth } from '../../middleware/auth.js';
import { mapListProduct } from '../products/products.repository.js';

const LIST_INCLUDE = {
  brand: { select: { id: true, name: true, slug: true } },
  images: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
  variants: { select: { color: true, size: true, stock: true } },
  productCategories: { select: { category: { select: { id: true, name: true, slug: true, genderTarget: true } } } },
  productStyles: { select: { style: { select: { id: true, name: true, slug: true } } } },
};

async function getWishlist(userId) {
  return prisma.wishlist.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => {
  const wishlist = await getWishlist(req.user.id);
  const items = await prisma.wishlistItem.findMany({
    where: { wishlistId: wishlist.id },
    include: { product: { include: LIST_INCLUDE } },
    orderBy: { createdAt: 'desc' },
  });
  return ok(res, items.map((i) => ({
    id: i.id,
    addedAt: i.createdAt,
    product: mapListProduct(i.product),
  })));
}));

router.get('/ids', asyncHandler(async (req, res) => {
  const wishlist = await prisma.wishlist.findUnique({ where: { userId: req.user.id }, include: { items: true } });
  return ok(res, { productIds: wishlist?.items.map((i) => i.productId) ?? [] });
}));

router.post('/items', asyncHandler(async (req, res) => {
  const { productId } = req.body ?? {};
  if (!productId) throw errors.badRequest('productId is required');
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, isActive: true } });
  if (!product || !product.isActive) throw errors.notFound('Product not found');

  const wishlist = await getWishlist(req.user.id);
  const existing = await prisma.wishlistItem.findUnique({
    where: { wishlistId_productId: { wishlistId: wishlist.id, productId } },
  });
  if (existing) return ok(res, { productId, added: true, alreadyPresent: true });

  await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId } });
  await prisma.wishlist.update({ where: { id: wishlist.id }, data: { updatedAt: new Date() } });
  await prisma.interaction.create({ data: { userId: req.user.id, productId, eventType: 'WISHLIST_ADD', source: 'wishlist' } }).catch(() => {});
  return ok(res, { productId, added: true }, undefined, 201);
}));

router.delete('/items/:productId', asyncHandler(async (req, res) => {
  const wishlist = await getWishlist(req.user.id);
  const existing = await prisma.wishlistItem.findUnique({
    where: { wishlistId_productId: { wishlistId: wishlist.id, productId: req.params.productId } },
  });
  if (existing) {
    await prisma.wishlistItem.delete({ where: { id: existing.id } });
    await prisma.interaction.create({ data: { userId: req.user.id, productId: req.params.productId, eventType: 'WISHLIST_REMOVE', source: 'wishlist' } }).catch(() => {});
  }
  return ok(res, { productId: req.params.productId, removed: true });
}));

export const wishlistRoutes = router;
