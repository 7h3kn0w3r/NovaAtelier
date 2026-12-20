'use client';

/**
 * Product card: editorial grid tile with hover zoom, wishlist toggle,
 * recommendation click tracking and honest badges (New / Sale / OOS).
 */
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { useStoreSession } from './session-provider';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, type ApiProduct } from '@/lib/site';

export function ProductCard({
  product,
  priority = false,
  showReason = false,
}: {
  product: ApiProduct;
  priority?: boolean;
  showReason?: boolean;
}) {
  const { user, wishlistIds, toggleWishlistLocal, refreshWishlist } = useStoreSession();
  const wishlisted = wishlistIds.has(product.id);
  const onSale = product.compareAtPrice != null && product.compareAtPrice > product.price;

  const trackClick = () => {
    // record CLICK interaction + recommendation feedback (fire & forget)
    api.post('/interactions', { productId: product.id, eventType: 'CLICK', source: 'product_card' }).catch(() => {});
    if (product.logId) {
      api.post('/recommendations/feedback', { logId: product.logId, eventType: 'CLICK' }).catch(() => {});
    }
  };

  const toggleWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      toast.info('Sign in to save pieces to your wishlist');
      return;
    }
    try {
      if (wishlisted) {
        await api.delete(`/wishlist/items/${product.id}`);
        toggleWishlistLocal(product.id, false);
      } else {
        await api.post('/wishlist/items', { productId: product.id });
        toggleWishlistLocal(product.id, true);
      }
    } catch (err) {
      toast.error(errorMessage(err));
      refreshWishlist();
    }
  };

  return (
    <div className="group relative">
      <Link
        href={`/products/${product.slug}`}
        onClick={trackClick}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${product.name} by ${product.brand?.name ?? 'Nova Atelier'}`}
      >
        <div className="relative aspect-[3/4] overflow-hidden bg-muted">
          { }
          <img
            src={product.image ?? `/images/products/${product.slug}.svg`}
            alt={product.imageAlt ?? `${product.name} — fashion product photography`}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            width={880}
            height={1173}
            onError={(e) => {
              const img = e.currentTarget;
              if (img.dataset.fallbackApplied) return;
              img.dataset.fallbackApplied = '1';
              img.src = `/images/products/${product.slug}.svg`;
            }}
            className={`h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] ${
              product.inStock === false ? 'opacity-70 saturate-50' : ''
            }`}
          />
          <div className="absolute left-0 top-0 flex flex-col gap-1.5 p-3">
            {onSale && (
              <span className="bg-accent px-2 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-accent-foreground">
                Sale
              </span>
            )}
            {product.isNew && !onSale && (
              <span className="bg-primary px-2 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-primary-foreground">
                New
              </span>
            )}
            {product.inStock === false && (
              <span className="bg-card px-2 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                Sold out
              </span>
            )}
          </div>
        </div>

        <div className="pt-3">
          <p className="label-micro text-muted-foreground/80">{product.brand?.name}</p>
          <h3 className="mt-1 text-sm font-medium leading-snug group-hover:underline group-hover:underline-offset-4">
            {product.name}
          </h3>
          <p className="mt-1 text-sm">
            {formatPrice(product.price)}
            {onSale && product.compareAtPrice && (
              <span className="ml-2 text-muted-foreground line-through">{formatPrice(product.compareAtPrice)}</span>
            )}
          </p>
          {showReason && product.reason && (
            <p className="mt-1.5 line-clamp-1 text-xs italic text-muted-foreground">{product.reason}</p>
          )}
        </div>
      </Link>

      <button
        type="button"
        onClick={toggleWishlist}
        aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        aria-pressed={wishlisted}
        className="absolute right-2.5 top-2.5 rounded-full bg-card/90 p-2 text-foreground/70 shadow-sm backdrop-blur transition-all hover:text-accent"
      >
        <Heart className={`h-4 w-4 ${wishlisted ? 'fill-accent text-accent' : ''}`} />
      </button>
    </div>
  );
}
