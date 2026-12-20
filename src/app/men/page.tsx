import type { Metadata } from 'next';
import { CatalogView, type CatalogSearchParams } from '@/components/catalog/catalog-view';

/**
 * /men — the men's catalogue. Clean URL is canonical; any filtered,
 * sorted or paginated permutation is noindex,follow (duplicate control).
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<CatalogSearchParams> }): Promise<Metadata> {
  const params = await searchParams;
  const filtered = ['brand', 'color', 'size', 'style', 'priceMin', 'priceMax', 'inStock', 'q', 'sort'].some((k) => params[k]);
  const page = Number.parseInt(String(params.page ?? '1'), 10) || 1;
  return {
    title: "Men's Fashion — Clothing, Sneakers & Tailoring",
    description:
      'Shop the Nova Atelier men\u2019s wardrobe: heavyweight streetwear, minimalist knitwear, half-canvassed tailoring and archive sneakers — with free shipping over $150.',
    alternates: { canonical: '/men' },
    ...(filtered || page > 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function MenPage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  const params = await searchParams;
  return (
    <CatalogView
      title="Men's wardrobe"
      description="Streetweight fleece to half-canvassed tailoring — every piece earns its place."
      gender="MEN"
      searchParams={params}
      basePath="/men"
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Men', href: '/men' },
      ]}
    />
  );
}
