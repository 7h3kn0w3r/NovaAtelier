/** Blog module — editorial content for the Journal (SEO surface). */
import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler, ok, errors } from '../../utils/http.js';

const router = Router();

router.get('/', asyncHandler(async (_req, res) => {
  const posts = await prisma.blogPost.findMany({
    where: { isPublished: true },
    orderBy: { publishedAt: 'desc' },
    select: {
      id: true, title: true, slug: true, excerpt: true, coverImage: true,
      authorName: true, tags: true, readingMinutes: true, publishedAt: true,
    },
  });
  return ok(res, posts);
}));

router.get('/:slug', asyncHandler(async (req, res) => {
  const post = await prisma.blogPost.findUnique({ where: { slug: req.params.slug } });
  if (!post || !post.isPublished) throw errors.notFound('Article not found');
  return ok(res, post);
}));

export const blogRoutes = router;
