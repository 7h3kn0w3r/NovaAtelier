import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiData } from '@/lib/api';
import { formatPrice, formatDateTime, ORDER_STATUS_LABELS } from '@/lib/site';
import { CancelOrderButton } from '@/components/store/cancel-order-button';

type Order = {
  orderNumber: string;
  status: string;
  subtotal: number; shippingFee: number; discount: number; total: number; currency: string;
  placedAt: string; cancelledAt: string | null; cancelReason: string | null;
  contactEmail: string; contactPhone: string;
  shipping: { name: string; line1: string; line2: string | null; city: string; state: string | null; postalCode: string; country: string };
  payment: { method: string; status: string; amount: number; paidAt: string | null; transactionRef: string | null } | null;
  items: { productName: string; productSlug: string; sku: string; size: string | null; color: string | null; imageUrl: string | null; unitPrice: number; quantity: number; lineTotal: number }[];
};

export default async function OrderDetailPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params;
  const order = await apiData<Order | null>(`/api/orders/${orderNumber}`, null, { noStore: true });
  if (!order) notFound();

  const cancellable = ['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING'].includes(order.status);

  return (
    <section aria-label={`Order ${order.orderNumber}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/account/orders" className="label-micro text-muted-foreground hover:text-accent">← All orders</Link>
          <h2 className="font-display mt-1 text-2xl">{order.orderNumber}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Placed {formatDateTime(order.placedAt)}</p>
        </div>
        <div className="text-right">
          <p className={`label-micro ${order.status === 'CANCELLED' ? 'text-muted-foreground' : 'text-accent'}`}>
            {ORDER_STATUS_LABELS[order.status] ?? order.status}
          </p>
          <p className="mt-1 text-sm">{formatPrice(order.total)}</p>
          {cancellable && <CancelOrderButton orderNumber={order.orderNumber} />}
        </div>
      </div>

      {order.cancelReason && (
        <p className="mt-4 border border-muted bg-muted/50 p-3 text-xs text-muted-foreground">
          Cancelled: {order.cancelReason}
        </p>
      )}

      {/* timeline */}
      <ol className="mt-8 grid grid-cols-4 gap-2 text-center text-[11px]" aria-label="Order progress">
        {[
          { key: 'CONFIRMED', label: 'Confirmed', done: !['PENDING_PAYMENT'].includes(order.status) && order.status !== 'CANCELLED' },
          { key: 'PROCESSING', label: 'Processing', done: ['PROCESSING', 'SHIPPED', 'DELIVERED'].includes(order.status) },
          { key: 'SHIPPED', label: 'Shipped', done: ['SHIPPED', 'DELIVERED'].includes(order.status) },
          { key: 'DELIVERED', label: 'Delivered', done: order.status === 'DELIVERED' },
        ].map((step) => (
          <li key={step.key} className={`border-t-2 pt-2 ${step.done ? 'border-accent text-accent' : 'border-border text-muted-foreground/60'}`}>
            {step.label}
          </li>
        ))}
      </ol>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_300px]">
        <ul className="divide-y border-y">
          {order.items.map((item) => (
            <li key={item.sku} className="flex items-center gap-4 py-4 text-sm">
              <Link href={`/products/${item.productSlug}`} className="relative aspect-[3/4] w-16 shrink-0 overflow-hidden bg-muted">
                { }
                <img src={item.imageUrl ?? `/images/products/${item.productSlug}.svg`} alt={item.productName} width={128} height={171} loading="lazy" className="h-full w-full object-cover" />
              </Link>
              <span className="flex-1">
                <Link href={`/products/${item.productSlug}`} className="font-medium hover:underline hover:underline-offset-4">{item.productName}</Link>
                <span className="mt-0.5 block text-xs capitalize text-muted-foreground">
                  {[item.color, item.size].filter(Boolean).join(' · ') || 'One size'} · {formatPrice(item.unitPrice)} × {item.quantity}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground/60">SKU {item.sku}</span>
              </span>
              <span>{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>

        <aside className="space-y-8">
          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Summary</h3>
            <dl className="mt-3 space-y-2">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{order.shippingFee === 0 ? 'Complimentary' : formatPrice(order.shippingFee)}</dd></div>
              <div className="flex justify-between border-t pt-2 font-medium"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
            </dl>
          </div>

          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Payment</h3>
            <p className="mt-3">
              {order.payment?.method === 'COD' ? 'Cash on delivery' : order.payment?.method}
              {' · '}
              {order.payment?.status === 'PAID' ? `paid ${order.payment.paidAt ? formatDateTime(order.payment.paidAt) : ''}` : order.payment?.status.toLowerCase()}
            </p>
            {order.payment?.transactionRef && (
              <p className="mt-1 text-[11px] text-muted-foreground">Ref {order.payment.transactionRef}</p>
            )}
          </div>

          <div className="border p-5 text-sm">
            <h3 className="label-micro text-muted-foreground">Delivery address</h3>
            <address className="mt-3 not-italic leading-relaxed text-muted-foreground">
              {order.shipping.name}<br />
              {order.shipping.line1}{order.shipping.line2 ? `, ${order.shipping.line2}` : ''}<br />
              {order.shipping.city}{order.shipping.state ? `, ${order.shipping.state}` : ''} {order.shipping.postalCode}<br />
              {order.shipping.country}
            </address>
          </div>
        </aside>
      </div>
    </section>
  );
}
