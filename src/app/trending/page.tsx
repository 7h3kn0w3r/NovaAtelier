import type { Metadata } from 'next';
import Link from 'next/link';
import { apiMeta } from '@/lib/api';
import { ProductCard } from '@/components/store/product-card';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import type { ApiProduct } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Trending Now — What the Store Is Wearing',
  description: 'Time-decayed engagement ranking: the pieces Nova Atelier shoppers are viewing, wishlisting and buying right now.',
  alternates: { canonical: '/trending' },
};

export default async function TrendingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const gender = typeof params.gender === 'string' && ['MEN', 'WOMEN'].includes(params.gender) ? params.gender : null;
  const rail = await apiMeta<ApiProduct[]>('/api/recommendations/trending?limit=24', { cookie: false, revalidate: 60 });
  let items = rail?.data ?? [];
  if (gender) items = items.filter((p) => p.genderTarget === 'UNISEX' || p.genderTarget === gender);

  return (
    <div className="container-page py-8 lg:py-12">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Trending', href: '/trending' }]} />
      <header className="mb-8 mt-4">
        <p className="label-micro text-muted-foreground">The pulse</p>
        <h1 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">Trending now</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          Ranked by engagement with a 21-day half-life — recent views, wishlists, carts and
          purchases weigh most. Popularity that actually means current.
        </p>
        <nav className="mt-5 flex gap-4 text-sm" aria-label="Filter trending">
          <Link href="/trending" className={gender ? 'text-muted-foreground hover:text-accent' : 'text-accent'}>All</Link>
          <Link href="/trending?gender=MEN" className={gender === 'MEN' ? 'text-accent' : 'text-muted-foreground hover:text-accent'}>Men</Link>
          <Link href="/trending?gender=WOMEN" className={gender === 'WOMEN' ? 'text-accent' : 'text-muted-foreground hover:text-accent'}>Women</Link>
        </nav>
      </header>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((product, i) => (
          <ProductCard key={product.id} product={product} priority={i < 8} showReason />
        ))}
      </div>
    </div>
  );
}
