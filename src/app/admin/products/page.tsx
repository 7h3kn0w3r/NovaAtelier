'use client';

/** Admin: product management list with search, stock overview, quick toggles. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';

type AdminProduct = {
  id: string; name: string; slug: string; price: number; compareAtPrice: number | null;
  genderTarget: string; isActive: boolean; isFeatured: boolean; brand: string;
  categories: string[]; styles: string[]; totalStock: number;
  ratingAvg: number | null; ratingCount: number; publishedAt: string; updatedAt: string;
};

export default function AdminProductsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (targetPage = page, query = q) => {
    setLoading(true);
    try {
      const res = await api.get<AdminProduct[]>(`/admin/products?page=${targetPage}&pageSize=15${query ? `&q=${encodeURIComponent(query)}` : ''}`);
      setProducts(res.data);
      setTotal(Number(res.meta?.total ?? 0));
      setPage(targetPage);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(1, '');   }, []);

  const toggleActive = async (product: AdminProduct) => {
    try {
      await api.patch(`/admin/products/${product.id}`, { isActive: !product.isActive });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, isActive: !p.isActive } : p)));
      toast.success(product.isActive ? 'Product deactivated' : 'Product activated');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Products</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total} products in the catalogue</p>
        </div>
        <div className="flex gap-2">
          <form
            onSubmit={(e) => { e.preventDefault(); load(1, q); }}
            className="flex gap-2"
          >
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products…" className="h-9 w-52" aria-label="Search products" />
            <Button type="submit" variant="outline" size="sm" className="h-9">Search</Button>
          </form>
        </div>
      </header>

      {loading ? (
        <div className="flex h-48 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>
      ) : (
        <div className="border overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="p-3 font-normal">Product</th>
                <th className="p-3 font-normal">Brand</th>
                <th className="p-3 font-normal">Price</th>
                <th className="p-3 font-normal">Stock</th>
                <th className="p-3 font-normal">Rating</th>
                <th className="p-3 font-normal">Status</th>
                <th className="p-3 text-right font-normal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="p-3">
                    <Link href={`/admin/products/${p.id}`} className="font-medium hover:underline hover:underline-offset-4">{p.name}</Link>
                    <span className="block text-[11px] text-muted-foreground">
                      {p.genderTarget.toLowerCase()} · {p.categories.slice(0, 2).join(', ')}
                      {p.isFeatured && <span className="ml-1.5 text-accent">★ featured</span>}
                    </span>
                  </td>
                  <td className="p-3 text-muted-foreground">{p.brand}</td>
                  <td className="p-3">{formatPrice(p.price)}</td>
                  <td className={`p-3 ${p.totalStock <= 5 ? 'font-medium text-accent' : ''}`}>{p.totalStock}</td>
                  <td className="p-3 text-muted-foreground">{p.ratingCount > 0 ? `${p.ratingAvg?.toFixed(1)} (${p.ratingCount})` : '—'}</td>
                  <td className="p-3">
                    <span className={`text-xs ${p.isActive ? 'text-accent' : 'text-muted-foreground'}`}>
                      {p.isActive ? 'active' : 'inactive'}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
                        <Link href={`/admin/products/${p.id}`}>Edit</Link>
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => toggleActive(p)}>
                        {p.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex justify-center gap-2 text-sm" aria-label="Pagination">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => load(page - 1)}>Previous</Button>
          <span className="flex items-center px-3 text-xs text-muted-foreground">Page {page} / {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => load(page + 1)}>Next</Button>
        </nav>
      )}
    </div>
  );
}
