import type { Metadata } from 'next';
import { CatalogView, type CatalogSearchParams } from '@/components/catalog/catalog-view';

export async function generateMetadata({ searchParams }: { searchParams: Promise<CatalogSearchParams> }): Promise<Metadata> {
  const params = await searchParams;
  const q = typeof params.q === 'string' && params.q ? params.q : null;
  return {
    title: q ? `Search: “${q}”` : 'Search the store',
    description: q ? `Search results for “${q}” at Nova Atelier.` : 'Search the Nova Atelier catalogue.',
    // search result pages: never indexable, links remain crawlable
    robots: { index: false, follow: true },
    alternates: { canonical: '/search' },
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  const params = await searchParams;
  return (
    <CatalogView
      title="Search"
      gender={typeof params.gender === 'string' && ['MEN', 'WOMEN'].includes(params.gender) ? (params.gender as 'MEN' | 'WOMEN') : undefined}
      searchParams={params}
      basePath="/search"
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Search', href: '/search' },
      ]}
    />
  );
}
