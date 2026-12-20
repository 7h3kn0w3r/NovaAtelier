'use client';

/** Sort control + mobile filter drawer trigger for the catalog toolbar. */
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { FilterSidebar, type FilterOptions } from './filter-sidebar';

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'popular', label: 'Most popular' },
  { value: 'rating', label: 'Top rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
];

export function CatalogToolbar({
  total,
  options,
  activeGender,
  lockedCategory,
}: {
  total: number;
  options: FilterOptions;
  activeGender?: 'MEN' | 'WOMEN';
  lockedCategory?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const currentSort = params.get('sort') ?? 'newest';

  const setSort = (value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set('sort', value);
    next.delete('page');
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="mb-6 flex items-center justify-between gap-3 border-b pb-4">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total} {total === 1 ? 'piece' : 'pieces'}
      </p>
      <div className="flex items-center gap-2">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" className="lg:hidden">
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" /> Filters
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[300px] overflow-y-auto">
            <SheetTitle className="font-display text-lg">Filters</SheetTitle>
            <div className="mt-6">
              <FilterSidebar options={options} activeGender={activeGender} lockedCategory={lockedCategory} />
            </div>
          </SheetContent>
        </Sheet>

        <Select value={currentSort} onValueChange={setSort}>
          <SelectTrigger size="sm" className="w-[170px]" aria-label="Sort products">
            <SelectValue placeholder="Sort" />
          </SelectTrigger>
          <SelectContent>
            {SORTS.map((s) => (
              <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
