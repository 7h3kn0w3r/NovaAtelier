import type { Metadata } from 'next';
import Link from 'next/link';
import { apiData, apiMeta } from '@/lib/api';
import { ProductCard } from '@/components/store/product-card';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import type { ApiProduct } from '@/lib/site';

export const metadata: Metadata = {
  title: 'New Arrivals — Fresh From the Ateliers',
  description: 'The latest arrivals at Nova Atelier — new season streetwear, tailoring and accessories, updated daily.',
  alternates: { canonical: '/new-arrivals' },
};

export default async function NewArrivalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const gender = typeof params.gender === 'string' && ['MEN', 'WOMEN'].includes(params.gender) ? params.gender : null;
  const [rail, products] = await Promise.all([
    apiMeta<ApiProduct[]>('/api/recommendations/new-arrivals?limit=40', { cookie: false, revalidate: 300 }) ?? { data: [] as ApiProduct[] },
    gender
      ? apiData<ApiProduct[]>(`/api/products?gender=${gender}&sort=newest&pageSize=24`, [], { cookie: false, revalidate: 300 })
      : Promise.resolve([] as ApiProduct[]),
  ]);
  const items = gender ? products : (rail?.data ?? []);

  return (
    <div className="container-page py-8 lg:py-12">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'New arrivals', href: '/new-arrivals' }]} />
      <header className="mb-8 mt-4">
        <p className="label-micro text-muted-foreground">Just in</p>
        <h1 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">New arrivals</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Everything published in the last 60 days — recommended and ranked fresh.
        </p>
        <nav className="mt-5 flex gap-4 text-sm" aria-label="Filter new arrivals">
          <Link href="/new-arrivals" className={gender ? 'text-muted-foreground hover:text-accent' : 'text-accent'}>All</Link>
          <Link href="/new-arrivals?gender=MEN" className={gender === 'MEN' ? 'text-accent' : 'text-muted-foreground hover:text-accent'}>Men</Link>
          <Link href="/new-arrivals?gender=WOMEN" className={gender === 'WOMEN' ? 'text-accent' : 'text-muted-foreground hover:text-accent'}>Women</Link>
        </nav>
      </header>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((product, i) => (
          <ProductCard key={product.id} product={product} priority={i < 8} />
        ))}
      </div>
    </div>
  );
}
