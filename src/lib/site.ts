/** Site-wide configuration shared by server and client components. */

export const SITE = {
  name: 'Nova Atelier',
  shortName: 'Nova',
  tagline: 'Considered fashion for men, women and everything between.',
  description:
    'Nova Atelier is a modern fashion house for men, women and unisex wardrobes — streetwear to tailoring, with personalised recommendations that actually understand your style.',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  currency: process.env.NEXT_PUBLIC_STORE_CURRENCY ?? 'USD',
  twitter: '@novaatelier',
} as const;

/** API base for server-side fetches (RSC / route handlers). */
export const API_BASE = process.env.API_INTERNAL_URL ?? 'http://localhost:3001';

/** Gateway port of the Express API (Caddy XTransformPort query param). */
export const API_GATEWAY_PORT = process.env.NEXT_PUBLIC_API_PORT ?? '3001';

export const GENDER_SECTIONS = [
  { gender: 'MEN' as const, label: 'Men', href: '/men' },
  { gender: 'WOMEN' as const, label: 'Women', href: '/women' },
];

export type ApiProduct = {
  id: string;
  slug: string;
  name: string;
  price: number;
  compareAtPrice: number | null;
  genderTarget: 'MEN' | 'WOMEN' | 'UNISEX';
  brand: { id?: string; name: string; slug: string } | null;
  image: string | null;
  imageAlt?: string;
  ratingAvg?: number | null;
  ratingCount?: number;
  colors?: string[];
  sizes?: string[];
  inStock?: boolean;
  isNew?: boolean;
  isFeatured?: boolean;
  score?: number;
  reason?: string | null;
  logId?: string;
  breakdown?: Record<string, number>;
  algorithm?: string;
};

export type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  meta?: Record<string, unknown> & {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
  error?: { code: string; message: string; details?: unknown };
};

export function formatPrice(cents: number | null | undefined): string {
  if (cents == null) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: SITE.currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date));
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};
