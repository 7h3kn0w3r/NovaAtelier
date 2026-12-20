import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { apiData, ApiError, apiFetch } from '@/lib/api';
import { ProductCard } from '@/components/store/product-card';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { JsonLd, breadcrumbJsonLd } from '@/components/store/json-ld';
import type { ApiProduct } from '@/lib/site';

type BrandDetail = {
  brand: { id: string; name: string; slug: string; description: string | null; country: string | null };
  products: ApiProduct[];
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const detail = await apiData<BrandDetail | null>(`/api/brands/${slug}`, null, { revalidate: 600 });
  if (!detail) return { title: 'Brand not found' };
  const description =
    detail.brand.description ??
    `${detail.brand.name} at Nova Atelier — considered fashion with personalised recommendations.`;
  return {
    title: `${detail.brand.name} — The House Directory`,
    description,
    alternates: { canonical: `/brands/${slug}` },
    openGraph: { title: `${detail.brand.name} · Nova Atelier`, description, url: `/brands/${slug}` },
  };
}

export default async function BrandPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let detail: BrandDetail;
  try {
    const res = await apiFetch<BrandDetail>(`/api/brands/${slug}`, { revalidate: 300 });
    detail = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Brands', href: '/brands' },
    { name: detail.brand.name, href: `/brands/${slug}` },
  ];

  return (
    <div className="container-page py-8 lg:py-12">
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      <Breadcrumbs items={breadcrumbs} />
      <header className="mb-10 mt-4">
        <div className="flex items-baseline justify-between">
          <h1 className="font-display text-3xl tracking-tight sm:text-4xl">{detail.brand.name}</h1>
          {detail.brand.country && <p className="label-micro text-muted-foreground/70">Est. {detail.brand.country}</p>}
        </div>
        {detail.brand.description && (
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">{detail.brand.description}</p>
        )}
      </header>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
        {detail.products.map((product, i) => (
          <ProductCard key={product.id} product={product} priority={i < 8} />
        ))}
      </div>
    </div>
  );
}
