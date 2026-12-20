'use client';

/** Shopping bag: quantity updates, availability warnings, totals. */
import Link from 'next/link';
import { Minus, Plus, Loader2, ShoppingBag, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';
import { Button } from '@/components/ui/button';
import { useStoreSession } from '@/components/store/session-provider';
import { toast } from 'sonner';

type CartItem = {
  id: string;
  variantId: string;
  quantity: number;
  product: { id: string; slug: string; name: string; price: number; image: string | null; brand: { name: string; slug: string } | null; isActive: boolean };
  variant: { id: string; sku: string; size: string | null; color: string | null; stock: number };
  lineTotal: number;
  available: boolean;
};

type Cart = { items: CartItem[]; totals: { subtotal: number; shippingFee: number; total: number; itemCount: number } };

export default function CartPage() {
  const { setCartCount } = useStoreSession();
  const [cart, setCart] = useState<Cart>({ items: [], totals: { subtotal: 0, shippingFee: 0, total: 0, itemCount: 0 } });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await api.get<Cart>('/cart');
      setCart(res.data);
      setCartCount(res.data.totals.itemCount);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load();   }, []);

  const update = async (item: CartItem, quantity: number) => {
    setBusy(item.id);
    try {
      const res = await api.patch<Cart>(`/cart/items/${item.id}`, { quantity });
      setCart(res.data);
      setCartCount(res.data.totals.itemCount);
    } catch (err) {
      toast.error(errorMessage(err));
      load();
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: CartItem) => {
    setBusy(item.id);
    try {
      const res = await api.delete<Cart>(`/cart/items/${item.id}`);
      setCart(res.data);
      setCartCount(res.data.totals.itemCount);
      toast.success('Removed from bag');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const hasIssues = cart.items.some((i) => !i.available);

  return (
    <div className="container-page py-8 lg:py-12">
      <header className="mb-8">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Your bag</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {cart.totals.itemCount} {cart.totals.itemCount === 1 ? 'piece' : 'pieces'}
        </p>
      </header>

      {loading ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading your bag…
        </div>
      ) : cart.items.length === 0 ? (
        <div className="border p-16 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground/40" />
          <p className="font-display mt-4 text-2xl">Your bag is empty</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Pieces you add are held here — and they teach your recommendations what you love.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/women" className="bg-primary px-6 py-3 text-sm font-medium text-primary-foreground">Shop women</Link>
            <Link href="/men" className="border px-6 py-3 text-sm font-medium">Shop men</Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-12 lg:grid-cols-[1fr_360px]">
          <ul className="divide-y border-y">
            {cart.items.map((item) => (
              <li key={item.id} className="flex gap-5 py-6">
                <Link href={`/products/${item.product.slug}`} className="relative aspect-[3/4] w-24 shrink-0 overflow-hidden bg-muted sm:w-28">
                  { }
                  <img
                    src={item.product.image ?? `/images/products/${item.product.slug}.svg`}
                    alt={item.product.name}
                    width={220}
                    height={293}
                    className="h-full w-full object-cover"
                  />
                </Link>
                <div className="flex flex-1 flex-col">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="label-micro text-muted-foreground/80">{item.product.brand?.name}</p>
                      <Link href={`/products/${item.product.slug}`} className="mt-1 inline-block text-sm font-medium hover:underline hover:underline-offset-4">
                        {item.product.name}
                      </Link>
                      <p className="mt-1 text-xs capitalize text-muted-foreground">
                        {[item.variant.color, item.variant.size].filter(Boolean).join(' · ') || 'One size'}
                      </p>
                    </div>
                    <p className="text-sm">{formatPrice(item.lineTotal)}</p>
                  </div>

                  {!item.available && (
                    <p className="mt-2 text-xs text-accent">
                      Only {item.variant.stock} left in stock — reduce the quantity or remove.
                    </p>
                  )}
                  {!item.product.isActive && (
                    <p className="mt-2 text-xs text-accent">This piece is no longer available.</p>
                  )}

                  <div className="mt-auto flex items-center justify-between pt-4">
                    <div className="flex items-center border" aria-label={`Quantity for ${item.product.name}`}>
                      <button
                        type="button"
                        onClick={() => update(item, item.quantity - 1)}
                        disabled={busy === item.id || item.quantity <= 1}
                        className="px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        {item.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                      </button>
                      <span className="w-8 text-center text-sm">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => update(item, item.quantity + 1)}
                        disabled={busy === item.id || item.quantity >= item.variant.stock}
                        className="px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(item)}
                      disabled={busy === item.id}
                      className="label-micro text-muted-foreground transition-colors hover:text-accent"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <aside className="h-fit border p-6 lg:sticky lg:top-28">
            <h2 className="font-display text-xl">Summary</h2>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatPrice(cart.totals.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd>{cart.totals.shippingFee === 0 ? 'Complimentary' : formatPrice(cart.totals.shippingFee)}</dd>
              </div>
              {cart.totals.shippingFee > 0 && (
                <p className="text-xs text-muted-foreground">
                  Add {formatPrice(15000 - cart.totals.subtotal)} more for complimentary shipping.
                </p>
              )}
              <div className="flex justify-between border-t pt-3 text-base font-medium">
                <dt>Total</dt>
                <dd>{formatPrice(cart.totals.total)}</dd>
              </div>
            </dl>

            {hasIssues && (
              <p className="mt-4 border border-accent/40 bg-accent/5 p-3 text-xs text-accent">
                Some items need attention before checkout.
              </p>
            )}

            <Button asChild size="lg" className="mt-6 w-full text-sm" aria-disabled={hasIssues}>
              <Link href="/checkout" aria-disabled={hasIssues} className={hasIssues ? 'pointer-events-none opacity-50' : ''}>
                Proceed to checkout
              </Link>
            </Button>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Cash on delivery · prices revalidated at checkout
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
