import type { Metadata } from 'next';
import { CatalogView, type CatalogSearchParams } from '@/components/catalog/catalog-view';

/**
 * /women — the women's catalogue. Clean URL is canonical; any filtered,
 * sorted or paginated permutation is noindex,follow (duplicate control).
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<CatalogSearchParams> }): Promise<Metadata> {
  const params = await searchParams;
  const filtered = ['brand', 'color', 'size', 'style', 'priceMin', 'priceMax', 'inStock', 'q', 'sort'].some((k) => params[k]);
  const page = Number.parseInt(String(params.page ?? '1'), 10) || 1;
  return {
    title: "Women's Fashion — Dresses, Tailoring & Accessories",
    description:
      'Shop the Nova Atelier women\u2019s wardrobe: bias silk slips, double-faced wool coats, quilted leather and smart tailoring — with free shipping over $150.',
    alternates: { canonical: '/women' },
    ...(filtered || page > 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function WomenPage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  const params = await searchParams;
  return (
    <CatalogView
      title="Women's wardrobe"
      description="Bias-cut silk to double-faced wool — considered pieces that outlast seasons."
      gender="WOMEN"
      searchParams={params}
      basePath="/women"
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Women', href: '/women' },
      ]}
    />
  );
}
