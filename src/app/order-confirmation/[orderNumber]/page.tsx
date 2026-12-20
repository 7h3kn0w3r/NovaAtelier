import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, Package, MapPin, Banknote, CreditCard } from 'lucide-react';
import { apiData } from '@/lib/api';
import { formatPrice, formatDate, ORDER_STATUS_LABELS } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Order confirmed',
  robots: { index: false, follow: false }, // private transaction page
};

type Order = {
  orderNumber: string;
  status: string;
  subtotal: number; shippingFee: number; discount: number; total: number; currency: string;
  placedAt: string;
  shipping: { name: string; line1: string; city: string; state: string | null; postalCode: string; country: string };
  payment: { method: string; status: string; amount: number; transactionRef: string | null } | null;
  coupon: { code: string; amount: number } | null;
  items: { productName: string; productSlug: string; sku: string; size: string | null; color: string | null; imageUrl: string | null; unitPrice: number; quantity: number; lineTotal: number }[];
};

export default async function OrderConfirmationPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params;
  // server-side ownership check happens in the API (404 when not yours)
  const order = await apiData<Order | null>(`/api/orders/${orderNumber}`, null, { noStore: true });
  if (!order) notFound();

  const isSimCard = order.payment?.method === 'SIM_CARD';
  const paymentStep = isSimCard
    ? {
        icon: CreditCard,
        title: 'Card payment (simulated)',
        detail: `${formatPrice(order.payment?.amount ?? order.total)} authorized via the simulated gateway — ref ${order.payment?.transactionRef ?? '—'}.`,
        done: order.payment?.status === 'PAID',
      }
    : {
        icon: Banknote,
        title: 'Cash on delivery',
        detail: `Pay ${formatPrice(order.payment?.amount ?? order.total)} in cash on arrival.`,
        done: order.payment?.status === 'PAID',
      };

  return (
    <div className="container-page max-w-3xl py-12">
      <div className="text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-accent" />
        <h1 className="font-display mt-5 text-3xl tracking-tight sm:text-4xl">Order confirmed</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Thank you — order <span className="font-medium text-foreground">{order.orderNumber}</span> was placed {formatDate(order.placedAt)}.
          {' '}Status: <span className="font-medium text-foreground">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span>
        </p>
      </div>

      <ol className="mt-10 border-y">
        {[
          paymentStep,
          { icon: Package, title: 'Packing & shipping', detail: 'Allow 1–3 business days before shipping.', done: ['SHIPPED', 'DELIVERED'].includes(order.status) },
          { icon: MapPin, title: 'Delivery', detail: `${order.shipping.line1}, ${order.shipping.city} ${order.shipping.postalCode}`, done: order.status === 'DELIVERED' },
        ].map((step, i) => (
          <li key={step.title} className="flex items-center gap-4 border-b py-5 last:border-b-0">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${step.done ? 'border-accent text-accent' : 'text-muted-foreground'}`}>
              <step.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-medium">{step.title}</p>
              <p className="text-xs text-muted-foreground">{step.detail}</p>
            </div>
            <span className="ml-auto text-xs text-muted-foreground">{i + 1} / 3</span>
          </li>
        ))}
      </ol>

      <section className="mt-10 border p-6" aria-label="Order summary">
        <h2 className="font-display text-lg">What&apos;s coming</h2>
        <ul className="mt-4 space-y-4">
          {order.items.map((item) => (
            <li key={item.sku} className="flex items-center gap-4 text-sm">
              <Link href={`/products/${item.productSlug}`} className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden bg-muted">
                { }
                <img src={item.imageUrl ?? `/images/products/${item.productSlug}.svg`} alt={item.productName} width={112} height={149} className="h-full w-full object-cover" />
              </Link>
              <span className="flex-1">
                <span className="block">{item.productName}</span>
                <span className="block text-xs capitalize text-muted-foreground">
                  {[item.color, item.size].filter(Boolean).join(' · ') || 'One size'} × {item.quantity}
                </span>
              </span>
              <span>{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-5 space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{order.shippingFee === 0 ? 'Complimentary' : formatPrice(order.shippingFee)}</dd></div>
          {order.discount > 0 && (
            <div className="flex justify-between text-accent"><dt>Discount{order.coupon ? ` (${order.coupon.code})` : ''}</dt><dd>−{formatPrice(order.discount)}</dd></div>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-medium"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
        </dl>
      </section>

      <div className="mt-10 flex justify-center gap-3">
        <Link href="/account/orders" className="border px-6 py-3 text-sm font-medium">Track my orders</Link>
        <Link href="/" className="bg-primary px-6 py-3 text-sm font-medium text-primary-foreground">Keep shopping</Link>
      </div>
    </div>
  );
}
