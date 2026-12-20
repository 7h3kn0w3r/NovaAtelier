/** JSON-LD structured data emitters (must mirror visible page content). */
import { SITE } from '@/lib/site';

type JsonLdProps = { data: Record<string, unknown> };

export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
       
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

export function organizationJsonLd(social?: { instagram?: string | null; twitter?: string | null }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE.name,
    url: SITE.url,
    logo: `${SITE.url}/logo.svg`,
    description: SITE.description,
    ...(social?.instagram || social?.twitter
      ? {
          sameAs: [social.instagram, social.twitter].filter(Boolean),
        }
      : {}),
  };
}

export function webSiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: SITE.url,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE.url}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; href: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE.url}${item.href}`,
    })),
  };
}

export type ProductJsonLdInput = {
  name: string;
  slug: string;
  description: string;
  brandName: string;
  price: number;
  currency: string;
  images: string[];
  inStock: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  reviews?: { author: string; rating: number; title?: string | null; body: string; date: string }[];
  sku?: string;
};

export function productJsonLd(input: ProductJsonLdInput) {
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.name,
    description: input.description,
    sku: input.sku,
    brand: { '@type': 'Brand', name: input.brandName },
    image: input.images.map((img) => (img.startsWith('http') ? img : `${SITE.url}${img}`)),
    offers: {
      '@type': 'Offer',
      url: `${SITE.url}/products/${input.slug}`,
      priceCurrency: input.currency,
      price: (input.price / 100).toFixed(2),
      availability: input.inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };
  // AggregateRating only when genuine approved reviews exist — never faked
  if (input.ratingCount > 0 && input.ratingAvg != null) {
    data.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: input.ratingAvg.toFixed(1),
      reviewCount: input.ratingCount,
    };
  }
  if (input.reviews?.length) {
    data.review = input.reviews.map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.author },
      datePublished: r.date,
      reviewBody: r.body,
      name: r.title ?? undefined,
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
    }));
  }
  return data;
}
