import type { Metadata } from 'next';
import Link from 'next/link';
import { apiData } from '@/lib/api';
import { Breadcrumbs } from '@/components/store/breadcrumbs';

type Brand = { id: string; name: string; slug: string; description?: string; country?: string; productCount?: number; isFeatured?: boolean };

export const metadata: Metadata = {
  title: 'The Houses — Brands We Stock',
  description: 'Ten fashion houses at Nova Atelier — from streetwear labels to Parisian tailoring ateliers.',
  alternates: { canonical: '/brands' },
};

export default async function BrandsPage() {
  const brands = await apiData<Brand[]>('/api/brands', []);

  return (
    <div className="container-page py-8 lg:py-12">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Brands', href: '/brands' }]} />
      <header className="mb-10 mt-4">
        <p className="label-micro text-muted-foreground">The houses</p>
        <h1 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">Brands we stock</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          Ten houses, one standard: fabrics that age well and cuts that last the decade.
        </p>
      </header>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {brands.map((brand) => (
          <Link key={brand.id} href={`/brands/${brand.slug}`} className="group border p-8 transition-colors hover:border-accent">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl group-hover:text-accent">{brand.name}</h2>
              {brand.country && <span className="label-micro text-muted-foreground/70">{brand.country}</span>}
            </div>
            {brand.description && (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{brand.description}</p>
            )}
            <p className="label-micro mt-6 text-muted-foreground/70">
              {brand.productCount} pieces
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
