import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

/**
 * robots.txt — keeps crawlers out of private and utility surfaces.
 * (robots.txt is a crawl directive, not a security mechanism — every
 * private area is additionally protected by authentication server-side.)
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/admin',
          '/account',
          '/cart',
          '/checkout',
          '/order-confirmation',
          '/wishlist',
          '/login',
          '/register',
          '/forgot-password',
          '/reset-password',
          '/search',               // query-generated pages
          '/*?*brand=',            // filtered catalog permutations
          '/*?*color=',
          '/*?*size=',
          '/*?*style=',
          '/*?*priceMin=',
          '/*?*sort=',
          '/*?*page=',
        ],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
