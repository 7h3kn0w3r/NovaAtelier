import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { apiData, apiMeta } from '@/lib/api';
import { SITE, type ApiProduct } from '@/lib/site';
import { ProductCard } from '@/components/store/product-card';
import { RecommendationRail } from '@/components/store/recommendation-rail';

type Category = { id: string; name: string; slug: string; genderTarget: string; productCount?: number };
type Brand = { id: string; name: string; slug: string; description?: string; country?: string };

const COLLECTION_TILES: Record<string, { slug: string; image: string; caption: string }[]> = {
  MEN: [
    { slug: 'hoodies', image: '/images/products/boxy-graphic-hoodie.jpg', caption: 'Heavyweight fleece, boxy cuts' },
    { slug: 'jackets', image: '/images/products/varsity-bomber-jacket.jpg', caption: 'Bombers & waxed cotton' },
    { slug: 'blazers', image: '/images/products/wool-suit-blazer.jpg', caption: 'Half-canvassed tailoring' },
    { slug: 'sneakers', image: '/images/products/runway-trainer.jpg', caption: 'Archive trainers, gum soles' },
  ],
  WOMEN: [
    { slug: 'dresses', image: '/images/products/bias-slip-dress.jpg', caption: 'Bias silk & column cuts' },
    { slug: 'coats', image: '/images/products/longline-wool-coat.jpg', caption: 'Double-faced wool' },
    { slug: 'handbags', image: '/images/products/quilted-shoulder-bag.jpg', caption: 'Quilted lambskin' },
    { slug: 'skirts', image: '/images/products/pleated-midi-skirt.jpg', caption: 'Knife pleats in satin' },
  ],
};

export default async function HomePage() {
  const [featured, trending, newArrivals, menCategories, womenCategories, brands, forYou] = await Promise.all([
    apiData<ApiProduct[]>('/api/products/featured?take=8', [], { cookie: false, revalidate: 300 }),
    apiMeta<ApiProduct[]>('/api/recommendations/trending?limit=10', { cookie: false, revalidate: 60 }) ?? { data: [] as ApiProduct[] },
    apiMeta<ApiProduct[]>('/api/recommendations/new-arrivals?limit=10', { cookie: false, revalidate: 300 }) ?? { data: [] as ApiProduct[] },
    apiData<Category[]>('/api/categories?gender=MEN', [], { cookie: false, revalidate: 3600 }),
    apiData<Category[]>('/api/categories?gender=WOMEN', [], { cookie: false, revalidate: 3600 }),
    apiData<Brand[]>('/api/brands?featured=true', [], { cookie: false, revalidate: 3600 }),
    apiMeta<ApiProduct[]>('/api/recommendations/for-you?limit=10', { noStore: true }) ?? null,
  ]);

  const personalised = forYou?.data ?? [];
  const hasPersonalised = personalised.length > 0;

  return (
    <>
      {/* ---------------------------- HERO ---------------------------- */}
      <section className="relative" aria-label="Campaign">
        <div className="relative h-[70vh] min-h-[480px] w-full overflow-hidden bg-muted">
          { }
          <img
            src="/images/hero.jpg"
            alt="Two models in Nova Atelier — one in streetwear, one in tailoring"
            className="h-full w-full object-cover"
            fetchPriority="high"
            width={1440}
            height={768}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-primary/70 via-primary/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0">
            <div className="container-page pb-14 sm:pb-20">
              <p className="label-micro text-primary-foreground/80">Autumn / Winter 2026</p>
              <h1 className="font-display mt-4 max-w-2xl text-4xl leading-[1.05] text-primary-foreground sm:text-6xl">
                Dress like the person<br />
                <em>you&apos;re becoming.</em>
              </h1>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
                {SITE.tagline} Streetwear to tailoring — with recommendations that learn your taste, not your data.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/women"
                  className="inline-flex items-center gap-2 bg-primary-foreground px-6 py-3 text-sm font-medium text-primary transition-transform hover:scale-[1.02]"
                >
                  Shop women <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/men"
                  className="inline-flex items-center gap-2 border border-primary-foreground/50 px-6 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-foreground/10"
                >
                  Shop men <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------- FEATURED BRANDS STRIP -------------------- */}
      <section className="border-b" aria-label="Featured brands">
        <div className="container-page flex flex-wrap items-center justify-center gap-x-10 gap-y-3 py-5">
          {brands.map((brand) => (
            <Link
              key={brand.id}
              href={`/brands/${brand.slug}`}
              className="font-display text-lg tracking-wide text-muted-foreground transition-colors hover:text-accent sm:text-xl"
            >
              {brand.name}
            </Link>
          ))}
        </div>
      </section>

      {/* ----------------------- COLLECTIONS -------------------------- */}
      {(['MEN', 'WOMEN'] as const).map((gender) => {
        const categories = gender === 'MEN' ? menCategories : womenCategories;
        const tiles = COLLECTION_TILES[gender];
        return (
          <section key={gender} className="py-14" aria-label={`${gender} collections`}>
            <div className="container-page">
              <div className="mb-6 flex items-end justify-between">
                <div>
                  <p className="label-micro text-muted-foreground">Collections</p>
                  <h2 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">
                    {gender === 'MEN' ? "Men's" : "Women's"} wardrobe
                  </h2>
                </div>
                <Link href={`/${gender.toLowerCase()}`} className="label-micro text-accent hover:underline">
                  Shop all {gender.toLowerCase()}
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {tiles.map((tile) => {
                  const category = categories.find((c) => c.slug === tile.slug);
                  return (
                    <Link
                      key={tile.slug}
                      href={`/${gender.toLowerCase()}/${tile.slug}`}
                      className="group relative block overflow-hidden bg-muted"
                    >
                      <div className="aspect-[3/4]">
                        { }
                        <img
                          src={tile.image}
                          alt={`${category?.name ?? tile.slug} — ${gender.toLowerCase()}'s collection`}
                          loading="lazy"
                          width={880}
                          height={1173}
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                        />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-primary/70 to-transparent p-4">
                        <p className="font-display text-lg text-primary-foreground">{category?.name ?? tile.slug}</p>
                        <p className="text-[11px] text-primary-foreground/80">{tile.caption}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })}

      {/* --------------------- PERSONALISED / TRENDING ----------------- */}
      {hasPersonalised ? (
        <section className="border-y bg-secondary/50 py-4" aria-label="Personalised for you">
          <RecommendationRail
            title="Selected for you"
            subtitle="Your hybrid recommendations — content, collaborative and context signals, blended."
            items={personalised}
            href="/account/preferences"
          />
        </section>
      ) : null}

      {/* -------------------------- FEATURED --------------------------- */}
      <section className="py-14" aria-label="Featured products">
        <div className="container-page">
          <div className="mb-6">
            <p className="label-micro text-muted-foreground">The edit</p>
            <h2 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">Featured this season</h2>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {featured.map((product, i) => (
              <ProductCard key={product.id} product={product} priority={i < 4} />
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------- PROMO BANNER ----------------------- */}
      <section className="border-y bg-primary py-16 text-primary-foreground" aria-label="Style quiz promotion">
        <div className="container-page grid items-center gap-10 lg:grid-cols-2">
          <div>
            <p className="label-micro text-primary-foreground/70">Two minutes</p>
            <h2 className="font-display mt-3 text-3xl leading-tight sm:text-5xl">
              Tell us your style.<br />
              <em>We&apos;ll remember it.</em>
            </h2>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-primary-foreground/85">
              Six quick questions — styles, colours, budget, sizes. Your answers seed your personal
              recommendation profile and evolve with every view, wishlist and purchase. Change them anytime.
            </p>
            <Link
              href="/style-quiz"
              className="mt-8 inline-flex items-center gap-2 bg-primary-foreground px-6 py-3 text-sm font-medium text-primary transition-transform hover:scale-[1.02]"
            >
              Take the style quiz <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="hidden justify-center lg:flex">
            <div className="grid w-full max-w-md grid-cols-2 gap-3">
              {['streetwear', 'minimalist', 'formal', 'vintage'].map((style) => (
                <div key={style} className="border border-primary-foreground/20 p-5">
                  <p className="font-display text-xl capitalize">{style}</p>
                  <p className="mt-1 text-xs text-primary-foreground/70">
                    {style === 'streetwear' && 'Graphics, relaxed fits'}
                    {style === 'minimalist' && 'Clean lines, quiet palette'}
                    {style === 'formal' && 'Tailoring & occasion wear'}
                    {style === 'vintage' && 'Heritage fabric & cuts'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------- TRENDING -------------------------- */}
      {trending?.data?.length ? (
        <RecommendationRail
          title="Trending now"
          subtitle="What the store is engaging with this week — time-decayed, never stale."
          items={trending.data}
          showReasons={false}
          href="/trending"
        />
      ) : null}

      {/* ------------------------- NEW ARRIVALS ------------------------ */}
      {newArrivals?.data?.length ? (
        <RecommendationRail
          title="New arrivals"
          subtitle="Fresh from the ateliers."
          items={newArrivals.data}
          showReasons={false}
          href="/new-arrivals"
        />
      ) : null}

      {/* --------------------------- JOURNAL --------------------------- */}
      <section className="border-t py-14" aria-label="Journal preview">
        <div className="container-page">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <p className="label-micro text-muted-foreground">The Journal</p>
              <h2 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">Style, considered</h2>
            </div>
            <Link href="/blog" className="label-micro text-accent hover:underline">All articles</Link>
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              { slug: 'building-a-minimalist-wardrobe', title: 'Building a Minimalist Wardrobe That Isn\u2019t Boring', excerpt: 'Minimalism is an editing discipline, not a colour palette.' },
              { slug: 'streetwear-grows-up', title: 'Streetwear Grows Up: Wearing Logos After 25', excerpt: 'The hoodie is fine. The outfit around it needs to grow up.' },
              { slug: 'smart-casual-field-guide', title: 'The Smart-Casual Field Guide', excerpt: 'What the dress code actually means, in clothes.' },
            ].map((post) => (
              <Link key={post.slug} href={`/blog/${post.slug}`} className="group">
                <div className="aspect-[16/10] overflow-hidden bg-muted">
                  { }
                  <img
                    src={`/images/blog/${post.slug}.svg`}
                    alt={post.title}
                    loading="lazy"
                    width={640}
                    height={400}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <h3 className="font-display mt-4 text-lg leading-snug group-hover:underline group-hover:underline-offset-4">{post.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{post.excerpt}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
