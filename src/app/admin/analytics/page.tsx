'use client';

/**
 * Admin: business intelligence — AOV, order-value stats, RFM customer
 * segmentation (computed from real order data server-side) and the
 * abandoned-cart marketing report. No emails are ever sent automatically;
 * recovery is a merchant decision.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, DollarSign, Users, ShoppingCart, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';

type Business = {
  aov: { value: number | null; revenuePaid: number; paidOrders: number; formula: string };
  orderStats: { count: number; averageValue: number | null; medianValue: number | null };
  rfm: {
    method: string;
    segments: { segment: string; customers: number; totalSpend: number; orders: number }[];
    customers: { name: string | undefined; email: string | undefined; recencyDays: number; orders: number; spend: number; scores: { r: number; f: number; m: number }; segment: string }[];
  };
};

type AbandonedRow = {
  cartId: string; customer: { name: string; email: string | null }; itemCount: number; subtotal: number;
  topProduct: string | null; lastActivity: string; idleHours: number;
};

type AbandonedMeta = { hours: number; totalCarts: number; totalValue: number; estimatedRecoverableAt10Pct: number };

const SEGMENT_COLORS: Record<string, string> = {
  Champions: 'text-accent',
  Loyal: 'text-accent',
  'Potential loyalists': 'text-foreground',
  'New customers': 'text-foreground',
  'At risk': 'text-destructive',
  Hibernating: 'text-destructive',
  'Needs attention': 'text-muted-foreground',
};

export default function AdminAnalyticsPage() {
  const [biz, setBiz] = useState<Business | null>(null);
  const [abandoned, setAbandoned] = useState<AbandonedRow[]>([]);
  const [abandonedMeta, setAbandonedMeta] = useState<AbandonedMeta | null>(null);
  const [sweeping, setSweeping] = useState(false);

  const load = async () => {
    try {
      const [bizRes, abRes] = await Promise.all([
        api.get<Business>('/admin/analytics/business'),
        api.get<AbandonedRow[]>('/admin/abandoned-carts?hours=24'),
      ]);
      setBiz(bizRes.data);
      setAbandoned(abRes.data);
      setAbandonedMeta((abRes.meta as unknown as AbandonedMeta) ?? null);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  useEffect(() => { load(); }, []);

  const sweep = async () => {
    setSweeping(true);
    try {
      const res = await api.post<{ swept: number }>('/admin/abandoned-carts/sweep');
      toast.success(`${res.data.swept} carts labelled ABANDONED (older than 7 days)`);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSweeping(false);
    }
  };

  if (!biz) {
    return <div className="flex h-64 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading analytics…</div>;
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Business intelligence computed from real order data — formulas stated, denominators explicit.
        </p>
      </header>

      {/* AOV + order value stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="border p-5">
          <p className="label-micro text-muted-foreground">Average order value</p>
          <p className="font-display mt-2 text-2xl">{biz.aov.value != null ? formatPrice(biz.aov.value) : '—'}</p>
          <p className="mt-1 text-xs text-muted-foreground">{formatPrice(biz.aov.revenuePaid)} ÷ {biz.aov.paidOrders} paid orders</p>
        </div>
        <div className="border p-5">
          <p className="label-micro text-muted-foreground">Orders (non-cancelled)</p>
          <p className="font-display mt-2 text-2xl">{biz.orderStats.count}</p>
          <p className="mt-1 text-xs text-muted-foreground">incl. COD pending collection</p>
        </div>
        <div className="border p-5">
          <p className="label-micro text-muted-foreground">Avg. order value (all)</p>
          <p className="font-display mt-2 text-2xl">{biz.orderStats.averageValue != null ? formatPrice(biz.orderStats.averageValue) : '—'}</p>
          <p className="mt-1 text-xs text-muted-foreground">median {biz.orderStats.medianValue != null ? formatPrice(biz.orderStats.medianValue) : '—'}</p>
        </div>
        <div className="border p-5">
          <p className="label-micro text-muted-foreground">Abandoned carts (24h+)</p>
          <p className="font-display mt-2 text-2xl">{abandonedMeta?.totalCarts ?? 0}</p>
          <p className="mt-1 text-xs text-muted-foreground">{abandonedMeta ? formatPrice(abandonedMeta.totalValue) : '—'} at risk</p>
        </div>
      </div>
      <p className="-mt-5 text-[11px] text-muted-foreground">
        Formula: {biz.aov.formula}. Revenue counts PAID payments only (COD is paid on delivery).
      </p>

      {/* RFM segmentation */}
      <section className="border p-6" aria-label="RFM customer segmentation">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display flex items-center gap-2 text-lg"><Users className="h-4 w-4 text-accent" /> RFM customer segments</h2>
          <p className="text-xs text-muted-foreground">{biz.rfm.method}</p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {biz.rfm.segments.map((s) => (
            <div key={s.segment} className="border p-4">
              <p className={`font-display text-lg ${SEGMENT_COLORS[s.segment] ?? ''}`}>{s.segment}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {s.customers} customers · {s.orders} orders · {formatPrice(s.totalSpend)} spend
              </p>
            </div>
          ))}
        </div>
        <div className="mt-5 border overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="p-3 font-normal">Customer</th>
                <th className="p-3 font-normal">Recency</th>
                <th className="p-3 font-normal">Frequency</th>
                <th className="p-3 font-normal">Monetary</th>
                <th className="p-3 font-normal">R · F · M</th>
                <th className="p-3 font-normal">Segment</th>
              </tr>
            </thead>
            <tbody>
              {biz.rfm.customers.map((c) => (
                <tr key={c.email ?? c.name} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="p-3">
                    {c.name}
                    <span className="block text-[11px] text-muted-foreground">{c.email}</span>
                  </td>
                  <td className="p-3 text-xs">{c.recencyDays}d ago</td>
                  <td className="p-3 text-xs">{c.orders}</td>
                  <td className="p-3 text-xs">{formatPrice(c.spend)}</td>
                  <td className="p-3 font-mono text-xs">{c.scores.r} · {c.scores.f} · {c.scores.m}</td>
                  <td className={`p-3 text-xs ${SEGMENT_COLORS[c.segment] ?? ''}`}>{c.segment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* abandoned carts marketing report */}
      <section className="border p-6" aria-label="Abandoned carts">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display flex items-center gap-2 text-lg">
            <ShoppingCart className="h-4 w-4 text-accent" /> Abandoned carts report
          </h2>
          <Button variant="outline" size="sm" onClick={sweep} disabled={sweeping}>
            {sweeping ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
            Sweep carts idle 7+ days
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Definition: ACTIVE carts with items and no activity for ≥ 24h. Nothing is emailed automatically —
          this report powers a manual, permission-respecting recovery decision.
          {abandonedMeta && ` Estimated recoverable at a 10% industry-benchmark recovery rate: ${formatPrice(abandonedMeta.estimatedRecoverableAt10Pct)}.`}
        </p>
        {abandoned.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No carts idle for 24h or more. 🎉</p>
        ) : (
          <div className="mt-4 border overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                  <th className="p-3 font-normal">Customer</th>
                  <th className="p-3 font-normal">Items</th>
                  <th className="p-3 font-normal">Value</th>
                  <th className="p-3 font-normal">Top product</th>
                  <th className="p-3 font-normal">Idle</th>
                </tr>
              </thead>
              <tbody>
                {abandoned.map((row) => (
                  <tr key={row.cartId} className="border-b last:border-b-0 hover:bg-muted/30">
                    <td className="p-3">
                      {row.customer.name}
                      {row.customer.email && <span className="block text-[11px] text-muted-foreground">{row.customer.email}</span>}
                    </td>
                    <td className="p-3 text-xs">{row.itemCount}</td>
                    <td className="p-3 text-xs">{formatPrice(row.subtotal)}</td>
                    <td className="p-3 text-xs">{row.topProduct}</td>
                    <td className="p-3 text-xs">{row.idleHours}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
