'use client';

/** PDP gallery with thumbnails and keyboard navigation. */
import { useState } from 'react';

export function ProductGallery({
  images,
  name,
}: {
  images: { url: string; alt: string; color?: string | null }[];
  name: string;
}) {
  const [active, setActive] = useState(0);
  if (images.length === 0) {
    return <div className="aspect-[3/4] w-full bg-muted" aria-label={`${name} — no image available`} />;
  }
  const current = images[Math.min(active, images.length - 1)];

  return (
    <div className="flex gap-4">
      <div className="hidden w-20 shrink-0 flex-col gap-3 sm:flex" role="tablist" aria-label="Product images">
        {images.map((img, i) => (
          <button
            key={img.url}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-label={`View image ${i + 1}`}
            onClick={() => setActive(i)}
            className={`aspect-[3/4] overflow-hidden bg-muted transition-all ${
              i === active ? 'ring-2 ring-ring ring-offset-2 ring-offset-background' : 'opacity-70 hover:opacity-100'
            }`}
          >
            { }
            <img src={img.url} alt="" loading="lazy" width={160} height={213} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>

      <div className="relative flex-1">
        <div className="aspect-[3/4] w-full overflow-hidden bg-muted">
          { }
          <img
            key={current.url}
            src={current.url}
            alt={current.alt ?? name}
            width={880}
            height={1173}
            fetchPriority="high"
            className="h-full w-full object-cover"
          />
        </div>
        {images.length > 1 && (
          <div className="mt-3 flex gap-2 sm:hidden">
            {images.map((img, i) => (
              <button
                key={img.url}
                type="button"
                aria-label={`View image ${i + 1}`}
                onClick={() => setActive(i)}
                className={`h-1.5 flex-1 ${i === active ? 'bg-foreground' : 'bg-border'}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
