/**
 * Shared server-rendered catalog view used by /men, /women,
 * /men/[category], /women/[category] and /search.
 */
import { Suspense } from 'react';
import { apiFetch, apiData } from '@/lib/api';
import { ApiError } from '@/lib/api';
import type { ApiProduct } from '@/lib/site';
import { ProductCard } from '@/components/store/product-card';
import { FilterSidebar, type FilterOptions } from '@/components/catalog/filter-sidebar';
import { CatalogToolbar } from '@/components/catalog/catalog-toolbar';
import { CatalogPagination } from '@/components/catalog/catalog-pagination';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { JsonLd, breadcrumbJsonLd } from '@/components/store/json-ld';
import Link from 'next/link';

export type CatalogSearchParams = Record<string, string | string[] | undefined>;

function toQuery(searchParams: CatalogSearchParams): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === 'string' && value) params.set(key, value);
    else if (Array.isArray(value) && value.length) params.set(key, value.join(','));
  }
  return params.toString();
}

function firstParam(searchParams: CatalogSearchParams, key: string): string | undefined {
  const v = searchParams[key];
  return Array.isArray(v) ? v[0] : v;
}

export async function CatalogView({
  title,
  description,
  gender,
  category,
  searchParams,
  basePath,
  breadcrumbs,
}: {
  title: string;
  description?: string | null;
  gender?: 'MEN' | 'WOMEN';
  category?: string;
  searchParams: CatalogSearchParams;
  basePath: string;
  breadcrumbs: { name: string; href: string }[];
}) {
  const query = toQuery(searchParams);
  const q = firstParam(searchParams, 'q');
  const page = Math.max(1, Number.parseInt(firstParam(searchParams, 'page') ?? '1', 10) || 1);

  // The route-level context (gender section, category slug) is ALWAYS applied
  // on top of any search-param filters — /men/hoodies means both.
  const contextualParams = new URLSearchParams(query);
  if (gender) contextualParams.set('gender', gender);
  if (category) contextualParams.set('category', category);
  if (!contextualParams.get('page') && page > 1) contextualParams.set('page', String(page));
  const listQuery = contextualParams.toString();

  const filterPath = `/api/products/filters${gender ? `?gender=${gender}` : ''}`;

  let products: ApiProduct[] = [];
  let total = 0;
  let totalPages = 1;
  let categoryInfo: { name: string; description?: string } | null = null;
  let apiFailed = false;

  try {
    const res = await apiFetch<ApiProduct[]>(`/api/products?${listQuery || 'page=1'}`, { noStore: true });
    products = res.data;
    total = Number(res.meta?.total ?? 0);
    totalPages = Number(res.meta?.totalPages ?? 1);
    categoryInfo = (res.meta?.category as { name: string; description?: string } | null) ?? null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && q) {
      // search with unknown category etc. — show empty state, not error
    } else {
      apiFailed = true;
    }
  }

  const options = await apiData<FilterOptions>(filterPath, {
    brands: [], styles: [], categories: [], colors: [], sizes: [], priceRange: { min: 0, max: 100000 },
  });

  return (
    <div className="container-page py-8 lg:py-12">
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      <Breadcrumbs items={breadcrumbs} />
      <header className="mb-8 mt-4">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">
          {categoryInfo?.name ?? title}
        </h1>
        {(categoryInfo?.description ?? description) && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {categoryInfo?.description ?? description}
          </p>
        )}
        {q && (
          <p className="mt-2 text-sm text-muted-foreground">
            Results for <span className="text-foreground">“{q}”</span>
          </p>
        )}
      </header>

      <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
        <div className="hidden lg:block">
          <Suspense fallback={<div className="h-96" />}>
            <FilterSidebar options={options} activeGender={gender} lockedCategory={category} />
          </Suspense>
        </div>

        <div>
          <Suspense fallback={<div className="h-12" />}>
            <CatalogToolbar total={total} options={options} activeGender={gender} lockedCategory={category} />
          </Suspense>

          {apiFailed ? (
            <div className="border border-destructive/30 bg-destructive/5 p-8 text-center">
              <p className="font-display text-xl">The catalogue is taking a moment</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Our storefront API didn&apos;t respond. Refresh in a few seconds.
              </p>
            </div>
          ) : products.length === 0 ? (
            <div className="border p-12 text-center">
              <p className="font-display text-2xl">Nothing matches — yet</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
                Try removing a filter or two, or browse the full collection.
              </p>
              <Link href={basePath} className="label-micro mt-6 inline-block text-accent hover:underline">
                Clear filters
              </Link>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
                {products.map((product, i) => (
                  <ProductCard key={product.id} product={product} priority={i < 8 && page === 1} />
                ))}
              </div>
              <CatalogPagination page={page} totalPages={totalPages} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
