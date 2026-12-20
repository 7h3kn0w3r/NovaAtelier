import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { apiData, apiFetch, ApiError } from '@/lib/api';
import { SITE, formatPrice, type ApiProduct } from '@/lib/site';
import { colorMeta } from '@shared/constants';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { ProductGallery } from '@/components/pdp/product-gallery';
import { VariantSelector } from '@/components/pdp/variant-selector';
import { ReviewsSection } from '@/components/pdp/reviews-section';
import { TrackView } from '@/components/pdp/track-view';
import { RecommendationRail } from '@/components/store/recommendation-rail';
import { JsonLd, productJsonLd, breadcrumbJsonLd } from '@/components/store/json-ld';

type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  genderTarget: 'MEN' | 'WOMEN' | 'UNISEX';
  material: string | null;
  season: string;
  occasion: string | null;
  brand: { name: string; slug: string; description?: string };
  images: { url: string; alt: string; color: string | null }[];
  variants: { id: string; sku: string; size: string | null; color: string | null; stock: number; isDefault: boolean }[];
  colors: string[];
  sizes: string[];
  categories: { id: string; name: string; slug: string; genderTarget: string }[];
  styles: { id: string; name: string; slug: string }[];
  ratingAvg: number | null;
  ratingCount: number;
  inStock: boolean;
  totalStock: number;
  isNew: boolean;
  publishedAt: string;
  reviews: { total: number; items: { id: string; rating: number; title: string | null; body: string; isVerifiedPurchase: boolean; authorName: string; createdAt: string }[] };
};

type SitemapEntry = { path: string; type: string };

export async function generateStaticParams() {
  const sitemap = await apiData<{ entries: SitemapEntry[] }>('/api/seo/sitemap', { entries: [] }, { cookie: false, revalidate: 3600 })
    .catch(() => ({ entries: [] as SitemapEntry[] }));
  return sitemap.entries
    .filter((e) => e.type === 'product')
    .map((e) => ({ slug: e.path.replace('/products/', '') }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await apiData<ProductDetail | null>(`/api/products/${slug}`, null, { cookie: false, revalidate: 300 });
  if (!product) return { title: 'Product not found' };

  const title = `${product.name} — ${product.brand.name} · ${formatPrice(product.price)}`;
  const description =
    product.description.split('.')[0].slice(0, 155) || `${product.name} by ${product.brand.name} at Nova Atelier.`;
  const image = product.images[0]?.url ?? '/images/hero.jpg';

  return {
    title,
    description,
    alternates: { canonical: `/products/${slug}` },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${SITE.url}/products/${slug}`,
      images: [{ url: image, width: 880, height: 1173, alt: product.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let product: ProductDetail;
  try {
    const res = await apiFetch<ProductDetail>(`/api/products/${slug}`, { cookie: false, revalidate: 120, tags: [`product:${slug}`] });
    product = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const [similar, completeLook, frequentlyBought] = await Promise.all([
    apiData<ApiProduct[]>(`/api/recommendations/similar/${product.id}?limit=8`, [], { cookie: false, revalidate: 120 }),
    apiData<ApiProduct[]>(`/api/recommendations/complete-the-look/${product.id}?limit=5`, [], { cookie: false, revalidate: 120 }),
    apiData<ApiProduct[]>(`/api/recommendations/frequently-bought-together/${product.id}?limit=4`, [], { cookie: false, revalidate: 120 }),
  ]);

  const onSale = product.compareAtPrice != null && product.compareAtPrice > product.price;
  const primaryCategory = product.categories[0];
  const genderBase = product.genderTarget === 'WOMEN' ? 'women' : 'men';

  const breadcrumbItems = [
    { name: 'Home', href: '/' },
    ...(product.genderTarget !== 'UNISEX' || primaryCategory
      ? [{ name: product.genderTarget === 'WOMEN' ? 'Women' : 'Men', href: `/${genderBase}` }]
      : []),
    ...(primaryCategory
      ? [{ name: primaryCategory.name, href: `/${primaryCategory.genderTarget.toLowerCase()}/${primaryCategory.slug}` }]
      : []),
    { name: product.name, href: `/products/${slug}` },
  ];

  return (
    <>
      <JsonLd data={productJsonLd({
        name: product.name,
        slug: product.slug,
        description: product.description.slice(0, 500),
        brandName: product.brand.name,
        price: product.price,
        currency: SITE.currency,
        images: product.images.map((i) => i.url),
        inStock: product.inStock,
        ratingAvg: product.ratingAvg,
        ratingCount: product.ratingCount,
        reviews: product.reviews.items.slice(0, 3).map((r) => ({
          author: r.authorName,
          rating: r.rating,
          title: r.title,
          body: r.body,
          date: new Date(r.createdAt).toISOString().slice(0, 10),
        })),
        sku: product.variants[0]?.sku,
      })} />
      <JsonLd data={breadcrumbJsonLd(breadcrumbItems)} />
      <TrackView productId={product.id} slug={product.slug} />

      <div className="container-page py-8 lg:py-12">
        <Breadcrumbs items={breadcrumbItems} />

        <div className="mt-6 grid gap-12 lg:grid-cols-2">
          <ProductGallery images={product.images} name={product.name} />

          <div className="lg:pt-4">
            <div className="flex items-center justify-between">
              <Link href={`/brands/${product.brand.slug}`} className="label-micro text-muted-foreground hover:text-accent">
                {product.brand.name}
              </Link>
              {product.isNew && (
                <span className="bg-primary px-2 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-primary-foreground">
                  New
                </span>
              )}
            </div>
            <h1 className="font-display mt-2 text-3xl leading-tight tracking-tight sm:text-4xl">{product.name}</h1>

            <div className="mt-4 flex items-baseline gap-3">
              <p className="text-2xl">{formatPrice(product.price)}</p>
              {onSale && product.compareAtPrice && (
                <>
                  <p className="text-base text-muted-foreground line-through">{formatPrice(product.compareAtPrice)}</p>
                  <span className="text-sm font-medium text-accent">
                    Save {Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100)}%
                  </span>
                </>
              )}
            </div>

            {product.ratingCount > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                ★ {product.ratingAvg?.toFixed(1)} · {product.ratingCount} {product.ratingCount === 1 ? 'review' : 'reviews'}
              </p>
            )}

            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted-foreground">{product.description}</p>

            <div className="mt-6 flex flex-wrap gap-2">
              {product.styles.map((s) => (
                <Link
                  key={s.id}
                  href={`/search?style=${s.slug}&gender=${product.genderTarget}`}
                  className="border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-accent hover:text-accent"
                >
                  {s.name}
                </Link>
              ))}
            </div>

            <div className="mt-8 border-t pt-8">
              <VariantSelector
                productId={product.id}
                productName={product.name}
                price={product.price}
                variants={product.variants}
              />
            </div>

            <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-3 border-t pt-6 text-sm">
              <DetailRow label="Material" value={product.material} />
              <DetailRow label="Season" value={product.season === 'ALL' ? 'All seasons' : product.season.toLowerCase()} />
              <DetailRow label="Occasion" value={product.occasion?.toLowerCase().replace('_', ' ')} />
              <DetailRow label="Fit" value={product.genderTarget === 'UNISEX' ? 'Unisex' : `${product.genderTarget.toLowerCase()}'s`} />
              {product.colors.length > 0 && (
                <div className="col-span-2 flex items-center gap-2">
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Colours</dt>
                  <dd className="flex gap-1.5">
                    {product.colors.map((c) => (
                      <span key={c} className="h-4 w-4 rounded-full border" style={{ backgroundColor: colorMeta(c).hex }} title={colorMeta(c).name} />
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>

      <RecommendationRail title="Frequently bought together" items={frequentlyBought} subtitle="Shoppers who bought this piece completed their order with…" />
      <RecommendationRail title="Complete the look" items={completeLook} subtitle="Styled to pair with this piece — different categories, same aesthetic." />
      <RecommendationRail title="You may also like" items={similar} subtitle="Similar cuts, fabrics and followings." />

      <div className="container-page">
        <ReviewsSection
          productId={product.id}
          productName={product.name}
          initialReviews={product.reviews.items}
          total={product.reviews.total}
          ratingAvg={product.ratingAvg}
        />
      </div>
    </>
  );
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline gap-2">
      <dt className="w-24 shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm capitalize text-foreground/90">{value}</dd>
    </div>
  );
}
