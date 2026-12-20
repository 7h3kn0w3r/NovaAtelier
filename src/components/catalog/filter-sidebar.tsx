'use client';

/**
 * Faceted filter sidebar. Filters live in the URL (server-rendered
 * filtering through the API); this component only edits search params.
 */
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback } from 'react';
import { X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { colorMeta } from '@shared/constants';

type Option = { id?: string; name: string; slug: string };
type ColorOption = string;

export type FilterOptions = {
  brands: Option[];
  styles: Option[];
  categories: Option[];
  colors: ColorOption[];
  sizes: string[];
  priceRange: { min: number; max: number };
};

export function FilterSidebar({
  options,
  activeGender,
  lockedCategory,
}: {
  options: FilterOptions;
  activeGender?: 'MEN' | 'WOMEN';
  lockedCategory?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const setParam = useCallback(
    (key: string, value: string | null, multi = false) => {
      const next = new URLSearchParams(params.toString());
      if (multi && value) {
        const current = next.get(key)?.split(',').filter(Boolean) ?? [];
        const updated = current.includes(value)
          ? current.filter((v) => v !== value)
          : [...current, value];
        if (updated.length) next.set(key, updated.join(','));
        else next.delete(key);
      } else if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      next.delete('page'); // any filter change resets pagination
      const qs = next.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const toggleMulti = (key: string, value: string) => setParam(key, value, true);
  const active = (key: string, value: string) => (params.get(key) ?? '').split(',').includes(value);
  const priceMin = Number(params.get('priceMin') ?? options.priceRange.min);
  const priceMax = Number(params.get('priceMax') ?? options.priceRange.max);
  const hasAnyFilter = ['brand', 'style', 'color', 'size', 'priceMin', 'priceMax', 'inStock', 'q'].some((k) => params.get(k));

  const format = (cents: number) => `$${Math.round(cents / 100)}`;

  return (
    <aside className="space-y-8 lg:sticky lg:top-28" aria-label="Product filters">
      {hasAnyFilter && (
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-muted-foreground"
          onClick={() => {
            const next = new URLSearchParams();
            const keep = lockedCategory ? [] : ['category', 'gender'];
            for (const k of keep) {
              const v = params.get(k);
              if (v) next.set(k, v);
            }
            const qs = next.toString();
            router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
          }}
        >
          <X className="mr-1 h-3 w-3" /> Clear all filters
        </Button>
      )}

      {!lockedCategory && options.categories.length > 0 && (
        <FilterBlock title="Category">
          <div className="space-y-2">
            {options.categories.map((c) => {
              const href = `/${(activeGender ?? 'men').toLowerCase()}/${c.slug}`;
              return (
                <a key={c.slug} href={href} className="block text-sm text-muted-foreground transition-colors hover:text-accent">
                  {c.name}
                </a>
              );
            })}
          </div>
        </FilterBlock>
      )}

      {options.brands.length > 0 && (
        <FilterBlock title="Brand">
          <div className="max-h-56 space-y-2.5 overflow-y-auto pr-2">
            {options.brands.map((b) => (
              <label key={b.slug} className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox checked={active('brand', b.slug)} onCheckedChange={() => toggleMulti('brand', b.slug)} aria-label={`Filter by brand ${b.name}`} />
                <span className={active('brand', b.slug) ? 'text-accent' : 'text-muted-foreground'}>{b.name}</span>
              </label>
            ))}
          </div>
        </FilterBlock>
      )}

      {options.colors.length > 0 && (
        <FilterBlock title="Colour">
          <div className="flex flex-wrap gap-2">
            {options.colors.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => toggleMulti('color', c)}
                aria-label={`Filter by colour ${colorMeta(c).name}`}
                aria-pressed={active('color', c)}
                title={colorMeta(c).name}
                className={`h-7 w-7 rounded-full border transition-all ${
                  active('color', c) ? 'border-accent ring-2 ring-ring ring-offset-2 ring-offset-background' : 'border-border hover:border-foreground/40'
                }`}
                style={{ backgroundColor: colorMeta(c).hex }}
              />
            ))}
          </div>
        </FilterBlock>
      )}

      {options.sizes.length > 0 && (
        <FilterBlock title="Size">
          <div className="flex flex-wrap gap-2">
            {options.sizes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggleMulti('size', s)}
                aria-pressed={active('size', s)}
                aria-label={`Filter by size ${s}`}
                className={`min-w-10 border px-2.5 py-1.5 text-xs transition-colors ${
                  active('size', s) ? 'border-accent bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </FilterBlock>
      )}

      {options.styles.length > 0 && (
        <FilterBlock title="Style">
          <div className="space-y-2.5">
            {options.styles.map((s) => (
              <label key={s.slug} className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox checked={active('style', s.slug)} onCheckedChange={() => toggleMulti('style', s.slug)} aria-label={`Filter by style ${s.name}`} />
                <span className={active('style', s.slug) ? 'text-accent' : 'text-muted-foreground'}>{s.name}</span>
              </label>
            ))}
          </div>
        </FilterBlock>
      )}

      <FilterBlock title="Price">
        <div className="space-y-4">
          <Slider
            min={options.priceRange.min}
            max={options.priceRange.max}
            step={500}
            value={[priceMin, priceMax]}
            onValueCommit={([min, max]) => {
              const next = new URLSearchParams(params.toString());
              if (min > options.priceRange.min) next.set('priceMin', String(min)); else next.delete('priceMin');
              if (max < options.priceRange.max) next.set('priceMax', String(max)); else next.delete('priceMax');
              next.delete('page');
              const qs = next.toString();
              router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
            }}
            aria-label="Price range"
          />
          <p className="text-xs text-muted-foreground">
            {format(priceMin)} — {format(priceMax)}
          </p>
        </div>
      </FilterBlock>

      <FilterBlock title="Availability">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={params.get('inStock') === 'true'}
            onCheckedChange={(checked) => setParam('inStock', checked ? 'true' : null)}
            aria-label="Only in-stock items"
          />
          <span className="text-muted-foreground">In stock only</span>
        </label>
      </FilterBlock>
    </aside>
  );
}

function FilterBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="label-micro mb-3.5 text-foreground/80">{title}</h3>
      {children}
    </section>
  );
}
