import Link from 'next/link';
import { apiData } from '@/lib/api';
import { formatPrice, formatDate, ORDER_STATUS_LABELS } from '@/lib/site';

type OrderSummary = {
  orderNumber: string;
  status: string;
  total: number;
  currency: string;
  placedAt: string;
  itemCount: number;
  paymentStatus: string | null;
  firstImage: string | null;
  items: { productName: string; quantity: number; lineTotal: number }[];
};

export default async function AccountOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(String(params.page ?? '1'), 10) || 1);
  const result = await apiData<{ orders: OrderSummary[]; totalPages: number }>(
    `/api/orders?page=${page}&pageSize=10`,
    { orders: [], totalPages: 1 },
    { noStore: true },
  );

  return (
    <section aria-label="Order history">
      <h2 className="font-display text-2xl">Orders</h2>
      {result.orders.length === 0 ? (
        <div className="mt-6 border p-12 text-center">
          <p className="font-display text-xl">No orders yet</p>
          <Link href="/" className="label-micro mt-4 inline-block text-accent hover:underline">Start shopping</Link>
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-4">
            {result.orders.map((order) => (
              <li key={order.orderNumber}>
                <Link
                  href={`/account/orders/${order.orderNumber}`}
                  className="flex items-center gap-5 border p-5 transition-colors hover:border-accent/50"
                >
                  <span className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden bg-muted">
                    { }
                    <img src={order.firstImage ?? '/images/hero.jpg'} alt="" width={112} height={149} className="h-full w-full object-cover" loading="lazy" />
                  </span>
                  <span className="flex-1">
                    <span className="font-display block text-lg">{order.orderNumber}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {formatDate(order.placedAt)} · {order.itemCount} {order.itemCount === 1 ? 'piece' : 'pieces'}
                      {order.items[0] ? ` · ${order.items[0].productName}${order.items.length > 1 ? ` +${order.items.length - 1} more` : ''}` : ''}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={`label-micro block ${order.status === 'CANCELLED' ? 'text-muted-foreground' : 'text-accent'}`}>
                      {ORDER_STATUS_LABELS[order.status] ?? order.status}
                    </span>
                    <span className="mt-1 block text-sm">{formatPrice(order.total)}</span>
                    {order.paymentStatus && (
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {order.paymentStatus === 'PAID' ? 'Paid' : order.paymentStatus === 'PENDING' ? 'Payment on delivery' : order.paymentStatus.toLowerCase()}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {result.totalPages > 1 && (
            <nav className="mt-6 flex justify-center gap-2 text-sm" aria-label="Pagination">
              {Array.from({ length: result.totalPages }, (_, i) => (
                <Link
                  key={i}
                  href={`/account/orders?page=${i + 1}`}
                  className={`border px-3 py-1.5 ${i + 1 === page ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
                >
                  {i + 1}
                </Link>
              ))}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
