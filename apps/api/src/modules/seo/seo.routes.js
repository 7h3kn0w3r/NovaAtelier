/**
 * SEO module — canonical URL inventory consumed by the Next.js sitemap.
 * Only active, canonical, indexable entities are exported.
 */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok } from '../../utils/http.js';
import { STORE } from '../../../../../packages/shared/constants.js';

const router = Router();

router.get('/sitemap', asyncHandler(async (_req, res) => {
  const [products, categories, brands, posts] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true },
      select: { slug: true, updatedAt: true, publishedAt: true },
      orderBy: { publishedAt: 'desc' },
    }),
    prisma.category.findMany({ where: { isActive: true }, select: { slug: true, genderTarget: true, updatedAt: true } }),
    prisma.brand.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
    prisma.blogPost.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
  ]);

  const entries = [
    { path: '/', changeFrequency: 'daily', priority: 1.0, type: 'home' },
    { path: '/men', changeFrequency: 'daily', priority: 0.9, type: 'gender' },
    { path: '/women', changeFrequency: 'daily', priority: 0.9, type: 'gender' },
    { path: '/new-arrivals', changeFrequency: 'daily', priority: 0.8, type: 'collection' },
    { path: '/trending', changeFrequency: 'daily', priority: 0.8, type: 'collection' },
    { path: '/brands', changeFrequency: 'weekly', priority: 0.7, type: 'brand-index' },
    { path: '/blog', changeFrequency: 'weekly', priority: 0.7, type: 'blog-index' },
    { path: '/style-quiz', changeFrequency: 'monthly', priority: 0.6, type: 'utility' },
    ...categories.map((c) => ({
      path: `/${c.genderTarget.toLowerCase()}/${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: 'daily',
      priority: 0.8,
      type: 'category',
    })),
    ...brands.map((b) => ({
      path: `/brands/${b.slug}`,
      lastModified: b.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.6,
      type: 'brand',
    })),
    ...products.map((p) => ({
      path: `/products/${p.slug}`,
      lastModified: p.updatedAt > p.publishedAt ? p.updatedAt : p.publishedAt,
      changeFrequency: 'weekly',
      priority: 0.7,
      type: 'product',
    })),
    ...posts.map((post) => ({
      path: `/blog/${post.slug}`,
      lastModified: post.updatedAt,
      changeFrequency: 'monthly',
      priority: 0.5,
      type: 'blog',
    })),
  ];

  return ok(res, { store: STORE.NAME, count: entries.length, entries });
}));

router.get('/site', asyncHandler(async (_req, res) => {
  return ok(res, {
    name: STORE.NAME,
    tagline: STORE.TAGLINE,
    social: {
      instagram: process.env.SOCIAL_INSTAGRAM ?? null,
      twitter: process.env.SOCIAL_TWITTER ?? null,
      pinterest: process.env.SOCIAL_PINTEREST ?? null,
    },
  });
}));

export const seoRoutes = router;
