'use client';

/**
 * Admin: coupon management (promotions).
 * Discounts are always computed by the backend at checkout — this console
 * only defines the rules (type, value, limits, expiry).
 */
import { useEffect, useState } from 'react';
import { Loader2, BadgePercent, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';

type Coupon = {
  id: string; code: string; description: string | null; type: 'PERCENT' | 'FIXED';
  value: number; minSubtotal: number; maxDiscount: number | null; expiresAt: string | null;
  usageLimit: number | null; usedCount: number; isActive: boolean;
  ordersRedeemed?: number; totalDiscounted?: number;
};


export default function AdminCouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    code: '', description: '', type: 'PERCENT', value: '10',
    minSubtotal: '0', maxDiscount: '', usageLimit: '', expiresAt: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<Coupon[]>('/admin/coupons');
      setCoupons(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post('/admin/coupons', {
        code: form.code,
        description: form.description || undefined,
        type: form.type,
        value: form.type === 'PERCENT' ? Number(form.value) : Math.round(Number(form.value) * 100),
        minSubtotal: Math.round(Number(form.minSubtotal || 0) * 100),
        maxDiscount: form.maxDiscount ? Math.round(Number(form.maxDiscount) * 100) : null,
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      });
      toast.success(`Coupon ${form.code.toUpperCase()} created`);
      setShowForm(false);
      setForm({ code: '', description: '', type: 'PERCENT', value: '10', minSubtotal: '0', maxDiscount: '', usageLimit: '', expiresAt: '' });
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const toggle = async (c: Coupon) => {
    try {
      await api.patch(`/admin/coupons/${c.id}`, { isActive: !c.isActive });
      setCoupons((prev) => prev.map((x) => (x.id === c.id ? { ...x, isActive: !c.isActive } : x)));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (c: Coupon) => {
    try {
      const res = await api.delete<{ deleted: boolean; deactivated?: boolean; reason?: string }>(`/admin/coupons/${c.id}`);
      toast.success(res.data.deleted ? `${c.code} deleted` : `${c.code} deactivated — ${res.data.reason}`);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Coupons</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Promotion rules. Validation, usage counting and discount math live in the checkout transaction (backend-only).
          </p>
        </div>
        <Button onClick={() => setShowForm((s) => !s)}>
          <Plus className="mr-1.5 h-4 w-4" /> New coupon
        </Button>
      </header>

      {showForm && (
        <form onSubmit={create} className="grid gap-4 border p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="code" className="text-xs text-muted-foreground">Code</Label>
            <Input id="code" required value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="SPRING25" className="mt-1.5" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="description" className="text-xs text-muted-foreground">Description (optional)</Label>
            <Input id="description" value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="25% off spring coats" className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="type" className="text-xs text-muted-foreground">Type</Label>
            <select id="type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="mt-1.5 h-9 w-full rounded border bg-background px-3 text-sm">
              <option value="PERCENT">Percent (%)</option>
              <option value="FIXED">Fixed amount ($)</option>
            </select>
          </div>
          <div>
            <Label htmlFor="value" className="text-xs text-muted-foreground">
              Value {form.type === 'PERCENT' ? '(1-100 %)' : '($)'}
            </Label>
            <Input id="value" required type="number" min="1" step={form.type === 'PERCENT' ? '1' : '0.01'}
              value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="minSubtotal" className="text-xs text-muted-foreground">Min subtotal ($)</Label>
            <Input id="minSubtotal" type="number" min="0" step="0.01" value={form.minSubtotal}
              onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })} className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="maxDiscount" className="text-xs text-muted-foreground">Max discount ($) — percent only</Label>
            <Input id="maxDiscount" type="number" min="0" step="0.01" value={form.maxDiscount}
              onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })} placeholder="none" className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="usageLimit" className="text-xs text-muted-foreground">Usage limit (total)</Label>
            <Input id="usageLimit" type="number" min="1" value={form.usageLimit}
              onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="unlimited" className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="expiresAt" className="text-xs text-muted-foreground">Expires at (optional)</Label>
            <Input id="expiresAt" type="date" value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="mt-1.5" />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <Button type="submit" disabled={creating}>
              {creating ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BadgePercent className="mr-1.5 h-4 w-4" />}
              Create coupon
            </Button>
            <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex h-48 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>
      ) : coupons.length === 0 ? (
        <div className="border p-10 text-center text-sm text-muted-foreground">No coupons yet — create the first promotion.</div>
      ) : (
        <div className="border overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="p-3 font-normal">Code</th>
                <th className="p-3 font-normal">Discount</th>
                <th className="p-3 font-normal">Rules</th>
                <th className="p-3 font-normal">Usage</th>
                <th className="p-3 font-normal">Impact</th>
                <th className="p-3 text-right font-normal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.id} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="p-3">
                    <span className={c.isActive ? 'font-mono font-medium' : 'font-mono text-muted-foreground line-through'}>{c.code}</span>
                    {c.description && <span className="block text-[11px] text-muted-foreground">{c.description}</span>}
                  </td>
                  <td className="p-3">
                    {c.type === 'PERCENT' ? `${c.value}%` : formatPrice(c.value)}
                    {c.type === 'PERCENT' && c.maxDiscount != null && (
                      <span className="block text-[11px] text-muted-foreground">cap {formatPrice(c.maxDiscount)}</span>
                    )}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {c.minSubtotal > 0 ? <>min {formatPrice(c.minSubtotal)}<br /></> : null}
                    {c.expiresAt ? <>expires {new Date(c.expiresAt).toISOString().slice(0, 10)}<br /></> : 'no expiry'}
                  </td>
                  <td className="p-3 text-xs">
                    {c.usedCount}{c.usageLimit != null ? ` / ${c.usageLimit}` : ''} redemptions
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {c.ordersRedeemed ?? 0} orders · {formatPrice(c.totalDiscounted ?? 0)} given
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => toggle(c)}>
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => remove(c)}>
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
