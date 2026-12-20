'use client';

/**
 * Variant selector + add-to-cart + wishlist for the PDP.
 * Enforces client-side stock hints; the API re-validates authoritatively.
 */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Heart, ShoppingBag, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { colorMeta } from '@shared/constants';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';
import { useStoreSession } from '@/components/store/session-provider';

export type PdpVariant = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  stock: number;
  isDefault: boolean;
};

export function VariantSelector({
  productId,
  productName,
  price,
  variants,
  recommendLogId,
}: {
  productId: string;
  productName: string;
  price: number;
  variants: PdpVariant[];
  recommendLogId?: string;
}) {
  const router = useRouter();
  const { user, wishlistIds, toggleWishlistLocal, setCartCount, refreshCart } = useStoreSession();
  const [adding, setAdding] = useState(false);
  const wishlisted = wishlistIds.has(productId);

  const colors = useMemo(() => [...new Set(variants.map((v) => v.color).filter(Boolean))], [variants]);
  const defaultVariant = variants.find((v) => v.isDefault) ?? variants[0];
  const [color, setColor] = useState<string | null>(defaultVariant?.color ?? null);

  const sizesForColor = useMemo(
    () => variants.filter((v) => (color ? v.color === color : true)),
    [variants, color],
  );
  const sizes = useMemo(() => [...new Set(sizesForColor.map((v) => v.size).filter(Boolean))], [sizesForColor]);
  const [size, setSize] = useState<string | null>(
    defaultVariant?.size && sizesForColor.some((v) => v.id === defaultVariant.id) ? defaultVariant.size : sizes[0] ?? null,
  );

  const selected = useMemo(
    () => variants.find((v) => (color ? v.color === color : true) && (size ? v.size === size : true)) ?? null,
    [variants, color, size],
  );

  const maxStock = selected?.stock ?? 0;
  const [quantity, setQuantity] = useState(1);

  const addToCart = async () => {
    if (!selected) {
      toast.info('Choose a size first');
      return;
    }
    if (selected.stock <= 0) {
      toast.error('This variant is out of stock');
      return;
    }
    setAdding(true);
    try {
      const res = await api.post<{ items: { quantity: number }[] }>('/cart/items', {
        variantId: selected.id,
        quantity,
      });
      const count = res.data.items.reduce((a, i) => a + i.quantity, 0);
      setCartCount(count);
      toast.success(`${quantity} × ${productName} added to your bag`);
      if (recommendLogId) {
        api.post('/recommendations/feedback', { logId: recommendLogId, eventType: 'CART_ADD' }).catch(() => {});
      }
    } catch (err) {
      toast.error(errorMessage(err));
      refreshCart();
    } finally {
      setAdding(false);
    }
  };

  const toggleWishlist = async () => {
    if (!user) {
      toast.info('Sign in to save pieces to your wishlist');
      router.push('/login');
      return;
    }
    try {
      if (wishlisted) {
        await api.delete(`/wishlist/items/${productId}`);
        toggleWishlistLocal(productId, false);
        toast.success('Removed from wishlist');
      } else {
        await api.post('/wishlist/items', { productId });
        toggleWishlistLocal(productId, true);
        toast.success('Saved to your wishlist');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-7">
      {/* colours */}
      {colors.length > 0 && (
        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <p className="label-micro text-foreground/80">Colour</p>
            {color && <p className="text-xs capitalize text-muted-foreground">{colorMeta(color).name}</p>}
          </div>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Colour">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={colorMeta(c).name}
                onClick={() => {
                  setColor(c);
                  setSize(null);
                }}
                className={`h-9 w-9 rounded-full border transition-all ${
                  color === c ? 'border-accent ring-2 ring-ring ring-offset-2 ring-offset-background' : 'border-border hover:border-foreground/40'
                }`}
                style={{ backgroundColor: colorMeta(c).hex }}
                title={colorMeta(c).name}
              />
            ))}
          </div>
        </div>
      )}

      {/* sizes */}
      {sizes.length > 0 && (
        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <p className="label-micro text-foreground/80">Size</p>
            {selected && maxStock > 0 && maxStock <= 3 && (
              <p className="text-xs text-accent">Only {maxStock} left</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
            {sizes.map((s) => {
              const variant = sizesForColor.find((v) => v.size === s);
              const outOfStock = !variant || variant.stock <= 0;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={size === s}
                  disabled={outOfStock}
                  onClick={() => setSize(s)}
                  className={`min-w-12 border px-3.5 py-2.5 text-sm transition-colors ${
                    size === s
                      ? 'border-primary bg-primary text-primary-foreground'
                      : outOfStock
                        ? 'cursor-not-allowed border-border text-muted-foreground/40 line-through'
                        : 'border-border text-foreground hover:border-foreground/50'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
          {size == null && sizes.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">Select a size to continue</p>
          )}
        </div>
      )}

      {/* quantity */}
      <div className="flex items-center gap-4">
        <p className="label-micro text-foreground/80">Qty</p>
        <div className="flex items-center border">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="px-3.5 py-2 text-sm hover:bg-muted"
            aria-label="Decrease quantity"
          >
            –
          </button>
          <span className="w-10 text-center text-sm" aria-live="polite">{quantity}</span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(Math.min(20, maxStock || 1), q + 1))}
            className="px-3.5 py-2 text-sm hover:bg-muted"
            aria-label="Increase quantity"
          >
            +
          </button>
        </div>
        <span className="text-sm text-muted-foreground">
          {maxStock > 0 ? `${formatPrice(price * quantity)} total` : ''}
        </span>
      </div>

      {/* actions */}
      <div className="flex gap-3">
        <Button
          size="lg"
          onClick={addToCart}
          disabled={adding || !selected || selected.stock <= 0}
          className="h-12 flex-1 text-sm"
        >
          {adding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShoppingBag className="mr-2 h-4 w-4" />}
          {selected && selected.stock <= 0 ? 'Sold out' : 'Add to bag'}
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={toggleWishlist}
          aria-pressed={wishlisted}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="h-12 w-12 shrink-0 p-0"
        >
          <Heart className={`h-5 w-5 ${wishlisted ? 'fill-accent text-accent' : ''}`} />
        </Button>
      </div>

      <ul className="space-y-2 border-t pt-5 text-xs leading-relaxed text-muted-foreground">
        <li>Complimentary shipping over $150 · flat $8 below</li>
        <li>Cash on delivery — pay when your order arrives</li>
        <li>Free returns within 30 days, unworn with tags</li>
      </ul>
    </div>
  );
}
