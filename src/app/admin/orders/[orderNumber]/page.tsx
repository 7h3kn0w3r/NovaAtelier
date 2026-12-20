'use client';

/** Admin: order detail with status transition + COD payment capture. */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, formatDateTime, ORDER_STATUS_LABELS } from '@/lib/site';

type Order = {
  orderNumber: string; status: string; total: number; subtotal: number; shippingFee: number;
  placedAt: string; cancelledAt: string | null; cancelReason: string | null;
  customer: string; contactEmail: string; contactPhone: string;
  shipping: { name: string; line1: string; line2: string | null; city: string; state: string | null; postalCode: string; country: string };
  payment: { method: string; status: string; amount: number; paidAt: string | null; transactionRef: string | null } | null;
  items: { productName: string; productSlug: string; sku: string; size: string | null; color: string | null; imageUrl: string | null; unitPrice: number; quantity: number; lineTotal: number }[];
};

const TRANSITIONS: Record<string, string[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export default function AdminOrderDetailPage() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Order>(`/admin/orders/${orderNumber}`)
      .then((r) => setOrder(r.data))
      .catch((err) => toast.error(errorMessage(err)));
  }, [orderNumber]);

  if (!order) {
    return <div className="flex h-64 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading order…</div>;
  }

  const move = async (next: string) => {
    setBusy(true);
    try {
      await api.patch(`/admin/orders/${orderNumber}/status`, { status: next });
      const res = await api.get<Order>(`/admin/orders/${orderNumber}`);
      setOrder(res.data);
      toast.success(`Order moved to ${next.toLowerCase()}${next === 'DELIVERED' ? ' — COD payment captured' : ''}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const options = TRANSITIONS[order.status] ?? [];

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/orders" className="label-micro text-muted-foreground hover:text-accent">← Orders</Link>
          <h1 className="font-display mt-1 text-2xl">{order.orderNumber}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {order.customer} · placed {formatDateTime(order.placedAt)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`label-micro ${order.status === 'CANCELLED' ? 'text-muted-foreground' : 'text-accent'}`}>
            {ORDER_STATUS_LABELS[order.status] ?? order.status}
          </span>
          {options.length > 0 && (
            <Select onValueChange={move} disabled={busy}>
              <SelectTrigger className="w-44" aria-label="Change order status">
                <SelectValue placeholder={busy ? 'Updating…' : 'Move status to…'} />
              </SelectTrigger>
              <SelectContent>
                {options.map((s) => <SelectItem key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
      </header>

      {order.status === 'DELIVERED' && order.payment?.status === 'PAID' && (
        <p className="border border-accent/40 bg-accent/5 p-3 text-xs text-accent">
          COD payment captured {order.payment.paidAt ? formatDateTime(order.payment.paidAt) : ''} · ref {order.payment.transactionRef}
        </p>
      )}
      {order.cancelReason && (
        <p className="border bg-muted/50 p-3 text-xs text-muted-foreground">Cancelled: {order.cancelReason}</p>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <ul className="divide-y border-y">
          {order.items.map((item) => (
            <li key={item.sku} className="flex items-center gap-4 py-3 text-sm">
              <span className="relative aspect-[3/4] w-12 shrink-0 overflow-hidden bg-muted">
                { }
                <img src={item.imageUrl ?? `/images/products/${item.productSlug}.svg`} alt="" width={96} height={128} loading="lazy" className="h-full w-full object-cover" />
              </span>
              <span className="flex-1">
                <Link href={`/products/${item.productSlug}`} className="font-medium hover:underline hover:underline-offset-4">{item.productName}</Link>
                <span className="mt-0.5 block text-xs capitalize text-muted-foreground">
                  {[item.color, item.size].filter(Boolean).join(' / ') || 'One size'} · {formatPrice(item.unitPrice)} × {item.quantity}
                </span>
              </span>
              <span>{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>

        <aside className="space-y-6">
          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Payment</h3>
            <p className="mt-2 capitalize">{order.payment?.method.toLowerCase()} · {order.payment?.status.toLowerCase()}</p>
            <p className="mt-1 text-lg">{formatPrice(order.payment?.amount ?? order.total)}</p>
          </div>
          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Customer</h3>
            <p className="mt-2">{order.contactEmail}</p>
            <p className="text-muted-foreground">{order.contactPhone}</p>
            <address className="mt-3 not-italic leading-relaxed text-muted-foreground">
              {order.shipping.name}<br />
              {order.shipping.line1}{order.shipping.line2 ? `, ${order.shipping.line2}` : ''}<br />
              {order.shipping.city}{order.shipping.state ? `, ${order.shipping.state}` : ''} {order.shipping.postalCode}<br />
              {order.shipping.country}
            </address>
          </div>
          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Totals</h3>
            <dl className="mt-2 space-y-1.5">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{order.shippingFee === 0 ? '—' : formatPrice(order.shippingFee)}</dd></div>
              <div className="flex justify-between border-t pt-1.5 font-medium"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
