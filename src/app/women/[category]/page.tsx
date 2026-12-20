import type { Metadata } from 'next';
import { CategoryPage, generateCategoryMetadata, categoryRobots } from '../../gender-category-page';
import type { CatalogSearchParams } from '@/components/catalog/catalog-view';

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<CatalogSearchParams>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const base = await generateCategoryMetadata({ params, gender: 'WOMEN' });
  const resolved = await searchParams;
  return { ...base, ...categoryRobots(resolved as Record<string, string | string[] | undefined>) };
}

export default async function WomenCategoryPage({ params, searchParams }: Props) {
  return CategoryPage({ params, searchParams, gender: 'WOMEN' });
}
