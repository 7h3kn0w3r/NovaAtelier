/** Editorial store footer — sticks to the viewport bottom on short pages. */
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { NewsletterForm } from './newsletter-form';

type Props = {
  menCategories: { id: string; name: string; slug: string }[];
  womenCategories: { id: string; name: string; slug: string }[];
  brands: { id: string; name: string; slug: string }[];
};

export function Footer({ menCategories, womenCategories, brands }: Props) {
  return (
    <footer className="mt-auto border-t bg-card">
      <div className="container-page grid grid-cols-2 gap-10 py-14 md:grid-cols-4 lg:grid-cols-6">
        <div className="col-span-2">
          <p className="font-display text-2xl">Nova Atelier</p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Considered fashion for men, women and everything between. Personal recommendations
            trained on your taste — never on anything you didn&apos;t choose to share.
          </p>
          <NewsletterForm />
        </div>

        <nav aria-label="Shop men">
          <p className="label-micro mb-4 text-muted-foreground">Men</p>
          <ul className="space-y-2.5 text-sm">
            <li><Link href="/men" className="text-muted-foreground hover:text-accent">Shop all men</Link></li>
            {menCategories.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link href={`/men/${c.slug}`} className="text-muted-foreground hover:text-accent">{c.name}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Shop women">
          <p className="label-micro mb-4 text-muted-foreground">Women</p>
          <ul className="space-y-2.5 text-sm">
            <li><Link href="/women" className="text-muted-foreground hover:text-accent">Shop all women</Link></li>
            {womenCategories.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link href={`/women/${c.slug}`} className="text-muted-foreground hover:text-accent">{c.name}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Brands">
          <p className="label-micro mb-4 text-muted-foreground">Brands</p>
          <ul className="space-y-2.5 text-sm">
            {brands.slice(0, 6).map((b) => (
              <li key={b.id}>
                <Link href={`/brands/${b.slug}`} className="text-muted-foreground hover:text-accent">{b.name}</Link>
              </li>
            ))}
            <li><Link href="/brands" className="text-muted-foreground hover:text-accent">All brands</Link></li>
          </ul>
        </nav>

        <nav aria-label="Company">
          <p className="label-micro mb-4 text-muted-foreground">House</p>
          <ul className="space-y-2.5 text-sm">
            <li><Link href="/blog" className="text-muted-foreground hover:text-accent">The Journal</Link></li>
            <li><Link href="/style-quiz" className="text-muted-foreground hover:text-accent">Style quiz</Link></li>
            <li><Link href="/account/orders" className="text-muted-foreground hover:text-accent">Track an order</Link></li>
            <li><Link href="/trending" className="text-muted-foreground hover:text-accent">Trending now</Link></li>
            <li><Link href="/new-arrivals" className="text-muted-foreground hover:text-accent">New arrivals</Link></li>
          </ul>
        </nav>
      </div>

      <div className="border-t">
        <div className="container-page flex flex-col items-center justify-between gap-3 py-6 text-xs text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} Nova Atelier. A demonstration store — no real transactions.</p>
          <p className="tracking-wide">COD payments only in this release</p>
        </div>
      </div>
    </footer>
  );
}
