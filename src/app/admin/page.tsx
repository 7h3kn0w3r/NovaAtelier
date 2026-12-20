'use client';

/** Admin dashboard: revenue, orders, best sellers, inventory, engagement. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, AlertTriangle, TrendingUp, DollarSign, ShoppingBag, Users, ShoppingCart } from 'lucide-react';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, formatDate } from '@/lib/site';

type Dashboard = {
  totals: {
    orders: number; revenuePaid: number; paidPayments: number; averageOrderValue: number | null; users: number;
    pendingReviews: number; recommendationImpressions30d: number; recommendationCtr30d: number | null;
    abandonedCarts24h: number; abandonedCartsValue24h: number;
  };
  ordersByStatus: Record<string, number>;
  revenueByDay: { day: string; revenue: number; orders: number }[];
  bestSellers: { product: { id: string; name: string; slug: string; image: string | null; brand: string | null }; unitsSold: number; revenue: number }[];
  popularCategories: { name: string; units: number }[];
  inventoryWarnings: { variantId: string; sku: string; size: string | null; color: string | null; stock: number; product: { name: string; slug: string } }[];
  recentOrders: { orderNumber: string; status: string; total: number; placedAt: string; customer: string; paymentStatus: string | null }[];
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);

  useEffect(() => {
    api.get<Dashboard>('/admin/dashboard')
      .then((r) => setData(r.data))
      .catch((err) => errorMessage(err));
  }, []);

  if (!data) {
    return <div className="flex h-64 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading dashboard…</div>;
  }

  const maxRevenue = Math.max(1, ...data.revenueByDay.map((d) => d.revenue));
  const chartHeight = 160;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Store pulse — revenue counts PAID payments only.</p>
      </header>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi icon={DollarSign} label="Revenue (paid)" value={formatPrice(data.totals.revenuePaid)} sub={`${data.totals.paidPayments} payments`} />
        <Kpi icon={ShoppingBag} label="Orders" value={String(data.totals.orders)} sub="excluding cancelled" />
        <Kpi icon={DollarSign} label="AOV" value={data.totals.averageOrderValue != null ? formatPrice(data.totals.averageOrderValue) : '—'} sub="revenue ÷ paid orders" />
        <Kpi icon={Users} label="Customers" value={String(data.totals.users)} sub={`${data.totals.pendingReviews} reviews pending`} />
        <Kpi icon={TrendingUp} label="Rec. CTR (30d)" value={data.totals.recommendationCtr30d != null ? `${(data.totals.recommendationCtr30d * 100).toFixed(1)}%` : '—'} sub={`${data.totals.recommendationImpressions30d} impressions`} />
      </div>

      {/* abandoned carts */}
      <section className="border p-6" aria-label="Abandoned carts">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display flex items-center gap-2 text-lg">
            <ShoppingCart className="h-4 w-4 text-accent" /> Abandoned carts (24h+)
          </h2>
          <Link href="/admin/analytics" className="label-micro text-accent hover:underline">Marketing report</Link>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="border p-4">
            <p className="label-micro text-muted-foreground">Carts idle 24h or more</p>
            <p className="font-display mt-1 text-2xl">{data.totals.abandonedCarts24h}</p>
          </div>
          <div className="border p-4">
            <p className="label-micro text-muted-foreground">Value at risk</p>
            <p className="font-display mt-1 text-2xl">{formatPrice(data.totals.abandonedCartsValue24h)}</p>
            <p className="mt-1 text-xs text-muted-foreground">No recovery emails are sent automatically — see the marketing report.</p>
          </div>
        </div>
      </section>

      {/* revenue chart (pure CSS bars — no chart lib weight for a 14-day window) */}
      <section className="border p-6" aria-label="Revenue, last 14 days">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-lg">Revenue — last 14 days</h2>
          <p className="text-xs text-muted-foreground">order value (not yet paid = COD pending)</p>
        </div>
        <div className="mt-6 flex items-end gap-1.5" style={{ height: chartHeight + 20 }}>
          {data.revenueByDay.map((d) => (
            <div key={d.day} className="group relative flex-1" title={`${d.day}: ${formatPrice(d.revenue)} (${d.orders} orders)`}>
              <div
                className="w-full bg-primary/80 transition-all group-hover:bg-accent"
                style={{ height: Math.max(2, (d.revenue / maxRevenue) * chartHeight) }}
              />
              <p className="mt-1.5 truncate text-center text-[9px] text-muted-foreground">{d.day.slice(5)}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* best sellers */}
        <section className="border p-6" aria-label="Best sellers">
          <h2 className="font-display text-lg">Best sellers</h2>
          <ul className="mt-4 space-y-3">
            {data.bestSellers.map((b) => (
              <li key={b.product.id} className="flex items-center gap-3 text-sm">
                <span className="relative aspect-[3/4] w-9 shrink-0 overflow-hidden bg-muted">
                  { }
                  <img src={b.product.image ?? `/images/products/${b.product.slug}.svg`} alt="" width={72} height={96} loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="flex-1 truncate">
                  <Link href={`/products/${b.product.slug}`} className="hover:underline hover:underline-offset-4">{b.product.name}</Link>
                  <span className="block text-xs text-muted-foreground">{b.product.brand}</span>
                </span>
                <span className="text-right">
                  <span className="block">{b.unitsSold} sold</span>
                  <span className="block text-xs text-muted-foreground">{formatPrice(b.revenue)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6">
          {/* popular categories */}
          <section className="border p-6" aria-label="Popular categories">
            <h2 className="font-display text-lg">Popular categories</h2>
            <ul className="mt-4 space-y-2.5">
              {data.popularCategories.map((c) => {
                const max = Math.max(...data.popularCategories.map((x) => x.units));
                return (
                  <li key={c.name} className="flex items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 truncate text-muted-foreground">{c.name}</span>
                    <span className="h-2 flex-1 bg-muted">
                      <span className="block h-full bg-accent/70" style={{ width: `${(c.units / max) * 100}%` }} />
                    </span>
                    <span className="w-8 text-right text-xs">{c.units}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* inventory warnings */}
          <section className="border p-6" aria-label="Inventory warnings">
            <h2 className="font-display flex items-center gap-2 text-lg">
              <AlertTriangle className="h-4 w-4 text-accent" /> Inventory warnings
            </h2>
            <ul className="mt-4 space-y-2 text-sm">
              {data.inventoryWarnings.slice(0, 6).map((w) => (
                <li key={w.variantId} className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {w.product.name}
                    <span className="ml-2 text-xs capitalize text-muted-foreground">{[w.color, w.size].filter(Boolean).join(' / ')}</span>
                  </span>
                  <span className={`shrink-0 text-xs font-medium ${w.stock === 0 ? 'text-destructive' : 'text-accent'}`}>
                    {w.stock === 0 ? 'SOLD OUT' : `${w.stock} left`}
                  </span>
                </li>
              ))}
              {data.inventoryWarnings.length === 0 && <li className="text-xs text-muted-foreground">All variants healthy (5+ in stock).</li>}
            </ul>
          </section>
        </div>
      </div>

      {/* recent orders */}
      <section className="border p-6" aria-label="Recent orders">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-lg">Recent orders</h2>
          <Link href="/admin/orders" className="label-micro text-accent hover:underline">All orders</Link>
        </div>
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="pb-2 font-normal">Order</th>
              <th className="pb-2 font-normal">Customer</th>
              <th className="pb-2 font-normal">Status</th>
              <th className="pb-2 font-normal">Payment</th>
              <th className="pb-2 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.recentOrders.map((o) => (
              <tr key={o.orderNumber} className="border-b last:border-b-0">
                <td className="py-2.5">
                  <Link href={`/admin/orders/${o.orderNumber}`} className="hover:underline hover:underline-offset-4">{o.orderNumber}</Link>
                  <span className="block text-[11px] text-muted-foreground">{formatDate(o.placedAt)}</span>
                </td>
                <td className="py-2.5">{o.customer}</td>
                <td className="py-2.5 text-xs">{o.status.toLowerCase()}</td>
                <td className="py-2.5 text-xs">{o.paymentStatus?.toLowerCase() ?? '—'}</td>
                <td className="py-2.5 text-right">{formatPrice(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub: string }) {
  return (
    <div className="border p-5">
      <div className="flex items-center justify-between">
        <p className="label-micro text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="font-display mt-2 text-2xl">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
