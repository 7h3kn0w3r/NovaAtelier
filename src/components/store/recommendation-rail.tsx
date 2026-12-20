'use client';

/**
 * Recommendation rail: horizontal scroller of product cards with
 * impression logging (already done server-side), click tracking and
 * explanation captions. Works for every recommendation slot.
 */
import { useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard } from './product-card';
import type { ApiProduct } from '@/lib/site';

export function RecommendationRail({
  title,
  subtitle,
  items,
  showReasons = true,
  href,
}: {
  title: string;
  subtitle?: string;
  items: ApiProduct[];
  showReasons?: boolean;
  href?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  if (!items || items.length === 0) return null;
  const scroll = (direction: 1 | -1) => {
    const el = trackRef.current;
    el?.scrollBy({ left: direction * (el.clientWidth * 0.8), behavior: 'smooth' });
  };

  return (
    <section className="py-10" aria-label={title}>
      <div className="container-page">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl tracking-tight sm:text-3xl">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2">
            {href && (
              <Link href={href} className="label-micro text-muted-foreground transition-colors hover:text-accent">
                View all
              </Link>
            )}
            <div className="hidden gap-1 sm:flex">
              <button
                type="button"
                onClick={() => scroll(-1)}
                aria-label={`Scroll ${title} left`}
                className="rounded-full border p-2 transition-colors hover:bg-muted"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scroll(1)}
                aria-label={`Scroll ${title} right`}
                className="rounded-full border p-2 transition-colors hover:bg-muted"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={trackRef}
          className="hide-scrollbar -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2"
        >
          {items.map((product, i) => (
            <div key={product.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] lg:w-[23%] xl:w-[19%]">
              <ProductCard product={product} priority={i < 4} showReason={showReasons} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
