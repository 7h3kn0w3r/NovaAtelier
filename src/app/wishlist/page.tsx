'use client';

/** Wishlist: saved pieces with move-to-bag and remove. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Heart, Loader2, ShoppingBag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, type ApiProduct } from '@/lib/site';
import { useStoreSession } from '@/components/store/session-provider';
import { ProductCard } from '@/components/store/product-card';

type WishlistItem = { id: string; addedAt: string; product: ApiProduct };

export default function WishlistPage() {
  const { user, loading: sessionLoading, toggleWishlistLocal, setCartCount } = useStoreSession();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const res = await api.get<WishlistItem[]>('/wishlist');
        setItems(res.data);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [user, sessionLoading]);

  const moveToBag = async (item: WishlistItem) => {
    setBusy(item.id);
    try {
      const variants = await api.get<{ variants: { id: string; stock: number; isDefault: boolean }[] }>(`/products/${item.product.slug}`);
      const variant = variants.data.variants.find((v) => v.stock > 0 && v.isDefault) ?? variants.data.variants.find((v) => v.stock > 0);
      if (!variant) throw new Error('No in-stock variant right now');
      const res = await api.post<{ items: { quantity: number }[] }>('/cart/items', { variantId: variant.id, quantity: 1 });
      setCartCount(res.data.items.reduce((a, i) => a + i.quantity, 0));
      toast.success(`${item.product.name} moved to your bag`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: WishlistItem) => {
    try {
      await api.delete(`/wishlist/items/${item.product.id}`);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      toggleWishlistLocal(item.product.id, false);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (sessionLoading || loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading wishlist…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-page border-mx-auto max-w-lg py-24 text-center">
        <Heart className="mx-auto h-10 w-10 text-muted-foreground/40" />
        <p className="font-display mt-4 text-3xl">Your wishlist lives with your account</p>
        <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground">
          Sign in to save pieces on any device — and to teach your recommendations what you love.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/login?next=/wishlist" className="bg-primary px-6 py-3 text-sm font-medium text-primary-foreground">Sign in</Link>
          <Link href="/register" className="border px-6 py-3 text-sm font-medium">Create account</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-8 lg:py-12">
      <header className="mb-8">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Wishlist</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {items.length} saved {items.length === 1 ? 'piece' : 'pieces'} — each one sharpens your recommendations.
        </p>
      </header>

      {items.length === 0 ? (
        <div className="border p-16 text-center">
          <Heart className="mx-auto h-10 w-10 text-muted-foreground/40" />
          <p className="font-display mt-4 text-2xl">Nothing saved yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Tap the heart on any piece to keep it here.
          </p>
          <Link href="/trending" className="label-micro mt-6 inline-block text-accent hover:underline">Browse trending</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <div key={item.id} className="space-y-2">
              <ProductCard product={item.product} />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-8 flex-1 text-xs" onClick={() => moveToBag(item)} disabled={busy === item.id}>
                  {busy === item.id ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : <ShoppingBag className="mr-1.5 h-3 w-3" />}
                  Move to bag
                </Button>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-muted-foreground" onClick={() => remove(item)} aria-label={`Remove ${item.product.name}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
