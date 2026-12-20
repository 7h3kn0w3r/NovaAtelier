'use client';

/** Admin: order management with status transitions. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, formatDate } from '@/lib/site';

type AdminOrder = {
  orderNumber: string; status: string; total: number; currency: string;
  placedAt: string; customer: string; email: string;
  paymentStatus: string | null; paymentMethod: string | null; itemCount: number;
};

const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [status, setStatus] = useState<string>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = async (targetStatus = status, targetPage = page, query = q) => {
    setLoading(true);
    try {
      const res = await api.get<AdminOrder[]>(
        `/admin/orders?page=${targetPage}&pageSize=15${targetStatus !== 'all' ? `&status=${targetStatus}` : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
      );
      setOrders(res.data);
      setTotal(Number(res.meta?.total ?? 0));
      setPage(targetPage);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load('all', 1, '');   }, []);

  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total} orders</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={status} onValueChange={(v) => { setStatus(v); load(v, 1, q); }}>
            <SelectTrigger className="w-44" aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</SelectItem>)}
            </SelectContent>
          </Select>
          <form onSubmit={(e) => { e.preventDefault(); load(status, 1, q); }} className="flex gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order # or customer…" className="w-52" aria-label="Search orders" />
            <Button type="submit" variant="outline">Search</Button>
          </form>
        </div>
      </header>

      {loading ? (
        <div className="flex h-48 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>
      ) : (
        <div className="border overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="p-3 font-normal">Order</th>
                <th className="p-3 font-normal">Customer</th>
                <th className="p-3 font-normal">Status</th>
                <th className="p-3 font-normal">Payment</th>
                <th className="p-3 font-normal">Items</th>
                <th className="p-3 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.orderNumber} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="p-3">
                    <Link href={`/admin/orders/${o.orderNumber}`} className="font-medium hover:underline hover:underline-offset-4">{o.orderNumber}</Link>
                    <span className="block text-[11px] text-muted-foreground">{formatDate(o.placedAt)}</span>
                  </td>
                  <td className="p-3">
                    {o.customer}
                    <span className="block text-[11px] text-muted-foreground">{o.email}</span>
                  </td>
                  <td className="p-3">
                    <span className={`text-xs ${o.status === 'CANCELLED' ? 'text-muted-foreground' : o.status === 'DELIVERED' ? 'text-accent' : ''}`}>
                      {o.status.toLowerCase().replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-3 text-xs">{o.paymentStatus?.toLowerCase() ?? '—'}{o.paymentMethod === 'COD' ? ' · COD' : ''}</td>
                  <td className="p-3">{o.itemCount}</td>
                  <td className="p-3 text-right">{formatPrice(o.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex justify-center gap-2" aria-label="Pagination">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => load(status, page - 1, q)}>Previous</Button>
          <span className="flex items-center px-3 text-xs text-muted-foreground">Page {page} / {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => load(status, page + 1, q)}>Next</Button>
        </nav>
      )}
    </div>
  );
}
