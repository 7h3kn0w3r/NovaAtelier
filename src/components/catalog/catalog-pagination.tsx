'use client';

/** Catalog pagination as crawlable links (self-canonical policy in metadata). */
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function CatalogPagination({ page, totalPages }: { page: number; totalPages: number }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  if (totalPages <= 1) return null;

  const hrefFor = (target: number) => {
    const next = new URLSearchParams(params.toString());
    if (target > 1) next.set('page', String(target));
    else next.delete('page');
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  const pages: (number | 'gap')[] = [];
  for (let i = 1; i <= totalPages; i += 1) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) pages.push(i);
    else if (pages[pages.length - 1] !== 'gap') pages.push('gap');
  }

  return (
    <nav className="mt-10 flex items-center justify-center gap-1.5" aria-label="Pagination">
      {page > 1 && (
        <a href={hrefFor(page - 1)} className="rounded-full border p-2 hover:bg-muted" aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </a>
      )}
      {pages.map((p, idx) =>
        p === 'gap' ? (
          <span key={`gap-${idx}`} className="px-1.5 text-muted-foreground">…</span>
        ) : (
          <a
            key={p}
            href={hrefFor(p)}
            aria-current={p === page ? 'page' : undefined}
            className={`flex h-9 min-w-9 items-center justify-center rounded-full border px-3 text-sm transition-colors ${
              p === page ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
            }`}
          >
            {p}
          </a>
        ),
      )}
      {page < totalPages && (
        <a href={hrefFor(page + 1)} className="rounded-full border p-2 hover:bg-muted" aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </a>
      )}
    </nav>
  );
}
