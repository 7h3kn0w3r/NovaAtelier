/**
 * Users module — profile, addresses, preferences (style quiz), sizes.
 * All endpoints require authentication; ownership is enforced by scoping
 * every query to req.user.id.
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  updateProfileSchema, addressSchema, preferencesSchema,
} from '../../../../../packages/shared/validation.js';

const router = Router();
router.use(requireAuth);

/* --------------------------------- profile ------------------------------ */

router.get('/me/profile', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: { profile: true },
  });
  return ok(res, {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    profile: user.profile
      ? {
          firstName: user.profile.firstName,
          lastName: user.profile.lastName,
          phone: user.profile.phone,
          marketingOptIn: user.profile.marketingOptIn,
          memberSince: user.createdAt,
        }
      : null,
  });
}));

router.patch('/me/profile', validateBody(updateProfileSchema), asyncHandler(async (req, res) => {
  const { firstName, lastName, phone, marketingOptIn } = req.body;
  await prisma.userProfile.upsert({
    where: { userId: req.user.id },
    create: { userId: req.user.id, firstName, lastName, phone, marketingOptIn },
    update: { firstName, lastName, phone, marketingOptIn },
  });
  return ok(res, { updated: true });
}));

/* -------------------------------- addresses ------------------------------ */

router.get('/me/addresses', asyncHandler(async (req, res) => {
  const addresses = await prisma.address.findMany({
    where: { userId: req.user.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  });
  return ok(res, addresses);
}));

router.post('/me/addresses', validateBody(addressSchema), asyncHandler(async (req, res) => {
  if (req.body.isDefault) {
    await prisma.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } });
  }
  const address = await prisma.address.create({ data: { ...req.body, userId: req.user.id } });
  return ok(res, address, undefined, 201);
}));

router.patch('/me/addresses/:id', validateBody(addressSchema.partial()), asyncHandler(async (req, res) => {
  const existing = await prisma.address.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!existing) throw errors.notFound('Address not found');
  if (req.body.isDefault) {
    await prisma.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } });
  }
  const address = await prisma.address.update({ where: { id: existing.id }, data: req.body });
  return ok(res, address);
}));

router.delete('/me/addresses/:id', asyncHandler(async (req, res) => {
  const existing = await prisma.address.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!existing) throw errors.notFound('Address not found');
  await prisma.address.delete({ where: { id: existing.id } });
  return ok(res, { deleted: true });
}));

/* ------------------------------- preferences ----------------------------- */

async function serializePreferences(userId) {
  const [pref, sizes] = await Promise.all([
    prisma.userPreference.findUnique({
      where: { userId },
      include: {
        styles: { include: { style: true } },
        brands: { include: { brand: true } },
        categories: { include: { category: true } },
      },
    }),
    prisma.userSize.findMany({ where: { userId } }),
  ]);
  if (!pref) {
    return { styles: [], colors: [], brands: [], budgetMin: null, budgetMax: null, categories: [], occasions: [], seasons: [], gender: null, sizes: [] };
  }
  const parseArr = (v) => { try { const p = JSON.parse(v ?? '[]'); return Array.isArray(p) ? p : []; } catch { return []; } };
  return {
    styles: pref.styles.map((s) => s.style),
    colors: parseArr(pref.preferredColors),
    brands: pref.brands.map((b) => b.brand),
    budgetMin: pref.budgetMin,
    budgetMax: pref.budgetMax,
    categories: pref.categories.map((c) => c.category),
    occasions: parseArr(pref.preferredOccasions),
    seasons: parseArr(pref.preferredSeasons),
    gender: pref.gender,
    sizes,
  };
}

router.get('/me/preferences', asyncHandler(async (req, res) => {
  return ok(res, await serializePreferences(req.user.id));
}));

router.put('/me/preferences', validateBody(preferencesSchema), asyncHandler(async (req, res) => {
  const {
    styles = [], colors = [], brands = [], budgetMin, budgetMax,
    categories = [], occasions = [], seasons = [], gender, sizes = [],
  } = req.body;

  // resolve slugs/keys to ids; scope categories to preferred gender when set
  // so MEN shoppers don't get WOMEN:* category rows (and vice versa)
  const categoryWhere = {
    slug: { in: categories },
    ...(gender === 'MEN' || gender === 'WOMEN' ? { genderTarget: gender } : {}),
  };
  const [styleRows, brandRows, categoryRows] = await Promise.all([
    styles.length ? prisma.style.findMany({ where: { slug: { in: styles } } }) : [],
    brands.length ? prisma.brand.findMany({ where: { slug: { in: brands } } }) : [],
    categories.length ? prisma.category.findMany({ where: categoryWhere }) : [],
  ]);

  const pref = await prisma.userPreference.upsert({
    where: { userId: req.user.id },
    create: {
      userId: req.user.id,
      gender,
      budgetMin: budgetMin ?? null,
      budgetMax: budgetMax ?? null,
      preferredColors: JSON.stringify(colors),
      preferredOccasions: JSON.stringify(occasions),
      preferredSeasons: JSON.stringify(seasons),
    },
    update: {
      gender,
      budgetMin: budgetMin ?? null,
      budgetMax: budgetMax ?? null,
      preferredColors: JSON.stringify(colors),
      preferredOccasions: JSON.stringify(occasions),
      preferredSeasons: JSON.stringify(seasons),
    },
  });

  // full-replace join rows (quiz semantics: latest answers win)
  await prisma.$transaction([
    prisma.userPreferenceStyle.deleteMany({ where: { preferenceId: pref.id } }),
    prisma.userPreferenceBrand.deleteMany({ where: { preferenceId: pref.id } }),
    prisma.userPreferenceCategory.deleteMany({ where: { preferenceId: pref.id } }),
    prisma.userSize.deleteMany({ where: { userId: req.user.id } }),
  ]);
  if (styleRows.length) {
    await prisma.userPreferenceStyle.createMany({ data: styleRows.map((s) => ({ preferenceId: pref.id, styleId: s.id })) });
  }
  if (brandRows.length) {
    await prisma.userPreferenceBrand.createMany({ data: brandRows.map((b) => ({ preferenceId: pref.id, brandId: b.id })) });
  }
  if (categoryRows.length) {
    await prisma.userPreferenceCategory.createMany({ data: categoryRows.map((c) => ({ preferenceId: pref.id, categoryId: c.id })) });
  }
  if (sizes.length) {
    // Deduplicate in JS for SQLite compatibility (skipDuplicates is PG-only in Prisma)
    const seenSizes = new Set();
    const uniqueSizes = [];
    for (const s of sizes) {
      const key = `${s.type}:${s.value}`;
      if (seenSizes.has(key)) continue;
      seenSizes.add(key);
      uniqueSizes.push({ userId: req.user.id, type: s.type, value: s.value });
    }
    if (uniqueSizes.length) {
      await prisma.userSize.createMany({ data: uniqueSizes });
    }
  }

  // prefer freshly declared sizes for guest cart merge convenience
  return ok(res, await serializePreferences(req.user.id));
}));

export const userRoutes = router;
