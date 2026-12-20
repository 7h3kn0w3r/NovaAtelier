'use client';

/**
 * Store header: desktop nav with editorial mega menu, mobile drawer,
 * expanding search, cart badge and account menu.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Heart, Search, ShoppingBag, User2, Menu, LogOut, Package, LayoutDashboard, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useStoreSession } from './session-provider';
import { api, errorMessage } from '@/lib/api-client';
import { toast } from 'sonner';

export type NavCategory = { id: string; name: string; slug: string; genderTarget: string; productCount?: number };
export type NavBrand = { id: string; name: string; slug: string };

type Props = {
  menCategories: NavCategory[];
  womenCategories: NavCategory[];
  brands: NavBrand[];
};

const MEGA_FEATURED: Record<string, { title: string; caption: string; href: string; image: string }> = {
  MEN: {
    title: 'The Minimalist Edit',
    caption: 'Quiet tailoring & merino knits',
    href: '/men/knitwear',
    image: '/images/products/merino-crew-sweater.jpg',
  },
  WOMEN: {
    title: 'After Dark',
    caption: 'Silk slips & sculptural heels',
    href: '/products/bias-slip-dress',
    image: '/images/products/bias-slip-dress.jpg',
  },
};

export function Header({ menCategories, womenCategories, brands }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, cartCount, wishlistIds, refreshSession } = useStoreSession();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    setSearchOpen(false);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
      await refreshSession();
      toast.success('Signed out');
      router.push('/');
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const renderMega = (gender: 'MEN' | 'WOMEN', categories: NavCategory[]) => {
    const featured = MEGA_FEATURED[gender];
    const cols = [categories.slice(0, 6), categories.slice(6, 12)];
    return (
      <div
        className="absolute left-0 right-0 top-full z-40 hidden border-b border-border bg-card shadow-[0_24px_48px_-24px_rgb(0_0_0/0.25)] group-hover:opacity-100 lg:opacity-0 lg:invisible lg:transition-all lg:duration-200 lg:group-hover:visible"
      >
        <div className="container-page grid grid-cols-12 gap-8 py-8">
          {cols.map((col, i) => (
            <div key={i} className="col-span-3 space-y-3">
              {col.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/${gender.toLowerCase()}/${cat.slug}`}
                  className="block text-sm text-muted-foreground transition-colors hover:text-accent"
                >
                  {cat.name}
                  {cat.productCount != null && cat.productCount === 0 ? null : (
                    <span className="ml-2 text-xs text-muted-foreground/60">{cat.productCount}</span>
                  )}
                </Link>
              ))}
            </div>
          ))}
          <div className="col-span-3">
            <p className="label-micro mb-4 text-muted-foreground">Collections</p>
            <div className="space-y-3 text-sm">
              <Link href={`/new-arrivals?gender=${gender}`} className="block text-muted-foreground hover:text-accent">New arrivals</Link>
              <Link href={`/trending?gender=${gender}`} className="block text-muted-foreground hover:text-accent">Trending now</Link>
              <Link href={`/search?sort=popular&gender=${gender}`} className="block text-muted-foreground hover:text-accent">Best sellers</Link>
              <Link href="/style-quiz" className="flex items-center gap-2 text-accent"><Sparkles className="h-3.5 w-3.5" /> Take the style quiz</Link>
            </div>
          </div>
          <div className="col-span-3">
            <Link href={featured.href} className="group/tile block">
              <div className="relative aspect-[4/5] overflow-hidden bg-muted">
                { }
                <img
                  src={featured.image}
                  alt={featured.title}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover/tile:scale-105"
                  loading="lazy"
                />
              </div>
              <p className="font-display mt-3 text-lg leading-tight">{featured.title}</p>
              <p className="text-xs text-muted-foreground">{featured.caption}</p>
            </Link>
          </div>
        </div>
      </div>
    );
  };

  return (
    <header
      className={`sticky top-0 z-50 border-b bg-background/90 backdrop-blur-md transition-shadow ${
        scrolled ? 'shadow-[0_1px_0_0_rgb(0_0_0/0.06)]' : ''
      }`}
    >
      <div className="bg-primary text-primary-foreground">
        <p className="container-page py-1.5 text-center text-[11px] tracking-[0.18em] uppercase">
          Complimentary shipping over $150 · Cash on delivery available
        </p>
      </div>

      <div className="container-page flex h-16 items-center justify-between gap-4">
        {/* left: mobile menu + logo */}
        <div className="flex items-center gap-3">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[320px] overflow-y-auto p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="border-b p-6">
                <Link href="/" className="font-display text-2xl tracking-tight">Nova Atelier</Link>
              </div>
              <MobileNav menCategories={menCategories} womenCategories={womenCategories} brands={brands} />
            </SheetContent>
          </Sheet>

          <Link href="/" className="font-display text-xl tracking-tight sm:text-[1.35rem]" aria-label="Nova Atelier home">
            Nova&nbsp;Atelier
          </Link>
        </div>

        {/* center: desktop nav */}
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Main">
          <div className="group relative">
            <Link
              href="/men"
              className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/men') ? 'text-accent' : ''}`}
            >
              Men
            </Link>
            {renderMega('MEN', menCategories)}
          </div>
          <div className="group relative">
            <Link
              href="/women"
              className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/women') ? 'text-accent' : ''}`}
            >
              Women
            </Link>
            {renderMega('WOMEN', womenCategories)}
          </div>
          <Link href="/new-arrivals" className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/new-arrivals') ? 'text-accent' : ''}`}>
            New
          </Link>
          <Link href="/trending" className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/trending') ? 'text-accent' : ''}`}>
            Trending
          </Link>
          <Link href="/brands" className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/brands') ? 'text-accent' : ''}`}>
            Brands
          </Link>
          <Link href="/blog" className={`label-micro py-2 transition-colors hover:text-accent ${isActive('/blog') ? 'text-accent' : ''}`}>
            Journal
          </Link>
        </nav>

        {/* right: search, wishlist, account, cart */}
        <div className="flex items-center gap-1 sm:gap-2">
          {searchOpen ? (
            <form onSubmit={submitSearch} className="flex items-center">
              <Input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => !query && setSearchOpen(false)}
                placeholder="Search the store…"
                className="h-9 w-40 border-0 bg-muted focus-visible:ring-0 sm:w-56"
                aria-label="Search products"
              />
              <Button type="submit" variant="ghost" size="icon" className="h-9 w-9" aria-label="Submit search">
                <Search className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <Button variant="ghost" size="icon" onClick={() => setSearchOpen(true)} aria-label="Open search">
              <Search className="h-5 w-5" />
            </Button>
          )}

          <Button variant="ghost" size="icon" asChild className="relative hidden sm:inline-flex" aria-label="Wishlist">
            <Link href="/wishlist">
              <Heart className="h-5 w-5" />
              {wishlistIds.size > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-medium text-accent-foreground">
                  {wishlistIds.size}
                </span>
              )}
            </Link>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Account">
                <User2 className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {user ? (
                <>
                  <DropdownMenuLabel>
                    <span className="text-xs font-normal text-muted-foreground">Signed in as</span>
                    <p className="font-display truncate text-base">{user.name}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild><Link href="/account"><User2 className="mr-2 h-4 w-4" /> My account</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/account/orders"><Package className="mr-2 h-4 w-4" /> Orders</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/account/preferences"><Sparkles className="mr-2 h-4 w-4" /> Style profile</Link></DropdownMenuItem>
                  {user.role === 'ADMIN' && (
                    <DropdownMenuItem asChild><Link href="/admin"><LayoutDashboard className="mr-2 h-4 w-4" /> Admin dashboard</Link></DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout}><LogOut className="mr-2 h-4 w-4" /> Sign out</DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem asChild><Link href="/login">Sign in</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/register">Create account</Link></DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild><Link href="/style-quiz"><Sparkles className="mr-2 h-4 w-4" /> Take the style quiz</Link></DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button variant="ghost" size="icon" asChild className="relative" aria-label={`Cart, ${cartCount} items`}>
            <Link href="/cart">
              <ShoppingBag className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
                  {cartCount > 9 ? '9+' : cartCount}
                </span>
              )}
            </Link>
          </Button>
        </div>
      </div>

      {/* mobile mega fallback: hover panels are desktop-only; mobile uses Sheet */}
    </header>
  );
}

function MobileNav({ menCategories, womenCategories, brands }: Props) {
  const [section, setSection] = useState<string | null>(null);
  return (
    <nav className="p-6 pt-4" aria-label="Mobile">
      <div className="space-y-1">
        {[
          { label: 'Men', key: 'men', cats: menCategories, base: '/men' },
          { label: 'Women', key: 'women', cats: womenCategories, base: '/women' },
        ].map(({ label, key, cats, base }) => (
          <div key={key} className="border-b pb-3">
            <button
              type="button"
              className="font-display flex w-full items-center justify-between py-2 text-lg"
              onClick={() => setSection(section === key ? null : key)}
              aria-expanded={section === key}
            >
              {label}
              <span className="text-sm text-muted-foreground">{section === key ? '–' : '+'}</span>
            </button>
            {section === key && (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 py-2">
                <Link href={base} className="col-span-2 text-sm font-medium text-accent">Shop all {label.toLowerCase()}</Link>
                {cats.map((cat) => (
                  <Link key={cat.id} href={`${base}/${cat.slug}`} className="text-sm text-muted-foreground">
                    {cat.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
        <div className="border-b py-3">
          <Link href="/new-arrivals" className="font-display text-lg">New arrivals</Link>
        </div>
        <div className="border-b py-3">
          <Link href="/trending" className="font-display text-lg">Trending</Link>
        </div>
        <div className="border-b py-3">
          <div className="font-display mb-2 text-lg">Brands</div>
          <div className="grid grid-cols-2 gap-2">
            {brands.slice(0, 10).map((brand) => (
              <Link key={brand.id} href={`/brands/${brand.slug}`} className="text-sm text-muted-foreground">
                {brand.name}
              </Link>
            ))}
          </div>
        </div>
        <div className="border-b py-3">
          <Link href="/blog" className="font-display text-lg">Journal</Link>
        </div>
        <div className="py-3">
          <Link href="/style-quiz" className="font-display text-lg text-accent">Take the style quiz →</Link>
        </div>
      </div>
    </nav>
  );
}
