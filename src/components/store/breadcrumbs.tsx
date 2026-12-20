import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function Breadcrumbs({ items }: { items: { name: string; href: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {items.map((item, i) => (
          <li key={item.href} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3 w-3 text-muted-foreground/50" aria-hidden="true" />}
            {i === items.length - 1 ? (
              <span aria-current="page" className="text-foreground/80">{item.name}</span>
            ) : (
              <Link href={item.href} className="transition-colors hover:text-accent">{item.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
