import type { Metadata } from 'next';
import { Playfair_Display, Inter } from 'next/font/google';
import { Toaster } from '@/components/ui/sonner';
import { Header } from '@/components/store/header';
import { Footer } from '@/components/store/footer';
import { StoreSessionProvider } from '@/components/store/session-provider';
import { apiData } from '@/lib/api';
import { SITE } from '@/lib/site';
import { JsonLd, organizationJsonLd, webSiteJsonLd } from '@/components/store/json-ld';
import './globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-playfair',
  style: ['normal', 'italic'],
});

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.name} — Modern fashion, personally recommended`,
    template: `%s · ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: ['fashion', 'ecommerce', 'menswear', 'womenswear', 'streetwear', 'minimalist fashion', 'personalised recommendations'],
  icons: { icon: '/favicon.svg' },
  openGraph: {
    type: 'website',
    siteName: SITE.name,
    title: `${SITE.name} — Modern fashion, personally recommended`,
    description: SITE.description,
    url: SITE.url,
    images: [{ url: '/images/hero.jpg', width: 1440, height: 768, alt: `${SITE.name} campaign` }],
  },
  twitter: {
    card: 'summary_large_image',
    site: SITE.twitter,
    title: `${SITE.name} — Modern fashion, personally recommended`,
    description: SITE.description,
    images: ['/images/hero.jpg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Navigation data (cached 1h without reading headers so static routes stay cacheable)
  const [menCategories, womenCategories, brands, social] = await Promise.all([
    apiData<{ id: string; name: string; slug: string; genderTarget: string }[]>('/api/categories?gender=MEN', [], { cookie: false, revalidate: 3600 }),
    apiData<{ id: string; name: string; slug: string; genderTarget: string }[]>('/api/categories?gender=WOMEN', [], { cookie: false, revalidate: 3600 }),
    apiData<{ id: string; name: string; slug: string }[]>('/api/brands', [], { cookie: false, revalidate: 3600 }),
    apiData<{ social: { instagram: string | null; twitter: string | null } }>('/api/seo/site', { social: { instagram: null, twitter: null } }, { cookie: false, revalidate: 3600 }),
  ]);

  return (
    <html lang="en" className={`${playfair.variable} ${inter.variable}`}>
      <body className="flex min-h-screen flex-col">
        <JsonLd data={organizationJsonLd(social.social)} />
        <JsonLd data={webSiteJsonLd()} />
        <StoreSessionProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
          >
            Skip to content
          </a>
          <Header menCategories={menCategories} womenCategories={womenCategories} brands={brands} />
          <main id="main" className="flex-1">
            {children}
          </main>
          <Footer
            menCategories={menCategories.slice(0, 6)}
            womenCategories={womenCategories.slice(0, 6)}
            brands={brands}
          />
        </StoreSessionProvider>
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
