import type { MetadataRoute } from 'next';
import { apiData } from '@/lib/api';
import { SITE } from '@/lib/site';

type SitemapEntry = {
  path: string;
  lastModified?: string;
  changeFrequency?: string;
  priority?: number;
};

/**
 * Dynamic XML sitemap fed by the API's canonical URL inventory.
 * Only active, indexable entities are included (no filters, no pagination
 * beyond the canonical pages, no private/account/admin URLs).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const result = await apiData<{ entries: SitemapEntry[] }>('/api/seo/sitemap', { entries: [] }, { revalidate: 3600 });

  return result.entries.map((entry) => ({
    url: `${SITE.url}${entry.path}`,
    lastModified: entry.lastModified ? new Date(entry.lastModified) : new Date(),
    changeFrequency: (entry.changeFrequency ?? 'weekly') as MetadataRoute.Sitemap[number]['changeFrequency'],
    priority: entry.priority ?? 0.5,
  }));
}
