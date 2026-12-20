import type { Metadata } from 'next';
import { apiData } from '@/lib/api';
import { CatalogView, type CatalogSearchParams } from '@/components/catalog/catalog-view';

/**
 * Gender-scoped category page: /men/[category], /women/[category].
 * SEO: canonical to the clean category URL; filtered/sorted/paginated
 * variants are noindex,follow so filter permutations never enter the index.
 */

const GENDER_LABEL = { MEN: 'Men', WOMEN: 'Women' } as const;

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<CatalogSearchParams>;
  gender: 'MEN' | 'WOMEN';
};

export async function generateCategoryMetadata({ params, gender }: Omit<Props, 'searchParams'>): Promise<Metadata> {
  const { category } = await params;
  const categories = await apiData<{ id: string; name: string; slug: string; description?: string }[]>(
    `/api/categories?gender=${gender}`,
    [],
  );
  const match = categories.find((c) => c.slug === category);
  const name = match?.name ?? category;
  const title = `${GENDER_LABEL[gender]}'s ${name} — Nova Atelier`;
  const description =
    match?.description ??
    `Shop ${GENDER_LABEL[gender].toLowerCase()}'s ${name.toLowerCase()} at Nova Atelier — considered fashion with personalised recommendations.`;
  const canonical = `/${gender.toLowerCase()}/${category}`;
  return { title, description, alternates: { canonical } };
}

export async function CategoryPage({ params, searchParams, gender }: Props) {
  const [{ category }, resolvedSearchParams] = await Promise.all([params, searchParams]);

  return (
    <CatalogView
      title={`${GENDER_LABEL[gender]}'s ${category}`}
      gender={gender}
      category={category}
      searchParams={resolvedSearchParams}
      basePath={`/${gender.toLowerCase()}/${category}`}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: GENDER_LABEL[gender], href: `/${gender.toLowerCase()}` },
        { name: category, href: `/${gender.toLowerCase()}/${category}` },
      ]}
    />
  );
}

/** noindex for filtered/sorted/paginated views (SEO duplicate control). */
export function categoryRobots(searchParams: Record<string, string | string[] | undefined>): { robots: Metadata['robots'] } {
  const filteredKeys = ['brand', 'color', 'size', 'style', 'priceMin', 'priceMax', 'inStock', 'q', 'sort'];
  const page = Number.parseInt(String(searchParams.page ?? '1'), 10) || 1;
  const isFiltered = filteredKeys.some((k) => searchParams[k]);
  const isPaged = page > 1;
  return {
    robots: isFiltered || isPaged ? { index: false, follow: true } : undefined,
  };
}
