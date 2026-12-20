'use client';

/** Admin: product editor — details, variants & inventory management. */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, GENDER_SECTIONS } from '@/lib/site';

type Variant = { id: string; sku: string; size: string | null; color: string | null; stock: number; isDefault: boolean };
type ProductDetail = {
  id: string; name: string; slug: string; description: string; price: number; compareAtPrice: number | null;
  brandId: string; brand: { id: string; name: string }; genderTarget: string;
  material: string | null; season: string; occasion: string | null;
  isActive: boolean; isFeatured: boolean;
  categoryIds: string[]; categories: { name: string; genderTarget: string }[];
  styleIds: string[]; styles: { name: string }[];
  variants: Variant[]; images: { url: string; alt: string }[];
  ratingAvg: number | null; ratingCount: number;
};

export default function AdminProductEditPage() {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [brands, setBrands] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; slug: string; genderTarget: string }[]>([]);
  const [styles, setStyles] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [newVariant, setNewVariant] = useState({ sku: '', size: '', color: 'black', stock: 10 });
  const [savingVariant, setSavingVariant] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<ProductDetail>(`/admin/products/${id}`).then((r) => r.data),
      api.get<{ id: string; name: string; slug: string }[]>('/brands').then((r) => r.data),
      api.get<{ id: string; name: string; slug: string; genderTarget: string }[]>('/categories').then((r) => r.data),
      api.get<{ styles: { id: string; name: string; slug: string }[] }>('/products/filters').then((r) => r.data.styles),
    ])
      .then(([p, b, c, s]) => {
        setProduct(p);
        setBrands(b);
        setCategories(c);
        setStyles(s);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, [id]);

  if (!product) {
    return <div className="flex h-64 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading product…</div>;
  }

  const patch = (data: Partial<ProductDetail>) => setProduct({ ...product, ...data });

  const saveDetails = async () => {
    setSaving(true);
    try {
      await api.patch(`/admin/products/${product.id}`, {
        name: product.name,
        description: product.description,
        price: product.price,
        compareAtPrice: product.compareAtPrice ?? null,
        brandId: product.brandId,
        genderTarget: product.genderTarget,
        material: product.material ?? undefined,
        season: product.season,
        occasion: product.occasion ?? undefined,
        isFeatured: product.isFeatured,
        isActive: product.isActive,
        categoryIds: product.categoryIds,
        styleIds: product.styleIds,
      });
      toast.success('Product saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const updateStock = async (variant: Variant, stock: number) => {
    try {
      await api.patch(`/admin/inventory/${variant.id}`, { stock: Math.max(0, stock) });
      patch({ variants: product.variants.map((v) => (v.id === variant.id ? { ...v, stock: Math.max(0, stock) } : v)) });
      toast.success(`${variant.sku} stock → ${Math.max(0, stock)}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const addVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVariant(true);
    try {
      const res = await api.post<Variant>(`/admin/products/${product.id}/variants`, {
        sku: newVariant.sku,
        size: newVariant.size || undefined,
        color: newVariant.color || undefined,
        stock: newVariant.stock,
      });
      patch({ variants: [...product.variants, res.data] });
      setNewVariant({ sku: '', size: '', color: 'black', stock: 10 });
      toast.success('Variant added');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingVariant(false);
    }
  };

  const toggleCategory = (categoryId: string) => {
    const has = product.categoryIds.includes(categoryId);
    patch({ categoryIds: has ? product.categoryIds.filter((c) => c !== categoryId) : [...product.categoryIds, categoryId] });
  };
  const toggleStyle = (styleId: string) => {
    const has = product.styleIds.includes(styleId);
    patch({ styleIds: has ? product.styleIds.filter((s) => s !== styleId) : [...product.styleIds, styleId] });
  };

  return (
    <div className="space-y-8">
      <header className="flex items-center justify-between">
        <div>
          <Link href="/admin/products" className="label-micro text-muted-foreground hover:text-accent">← Products</Link>
          <h1 className="font-display mt-1 text-2xl">{product.name}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">/products/{product.slug}</p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox checked={product.isActive} onCheckedChange={(v) => patch({ isActive: Boolean(v) })} aria-label="Active" /> Active
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={product.isFeatured} onCheckedChange={(v) => patch({ isFeatured: Boolean(v) })} aria-label="Featured" /> Featured
          </label>
          <Button onClick={saveDetails} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save changes
          </Button>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* details */}
        <section className="space-y-4 border p-6">
          <h2 className="font-display text-lg">Details</h2>
          <div>
            <Label className="text-xs text-muted-foreground">Name</Label>
            <Input value={product.name} onChange={(e) => patch({ name: e.target.value })} className="mt-1.5" aria-label="Product name" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Description</Label>
            <Textarea value={product.description} onChange={(e) => patch({ description: e.target.value })} className="mt-1.5 min-h-32" aria-label="Description" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">Price (cents)</Label>
              <Input type="number" value={product.price} onChange={(e) => patch({ price: Number(e.target.value) })} className="mt-1.5" aria-label="Price in cents" />
              <p className="mt-1 text-[11px] text-muted-foreground">{formatPrice(product.price)}</p>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Compare-at (cents)</Label>
              <Input type="number" value={product.compareAtPrice ?? ''} onChange={(e) => patch({ compareAtPrice: e.target.value ? Number(e.target.value) : null })} className="mt-1.5" aria-label="Compare price in cents" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">Brand</Label>
              <Select value={product.brandId} onValueChange={(v) => patch({ brandId: v })}>
                <SelectTrigger className="mt-1.5" aria-label="Brand"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Gender</Label>
              <Select value={product.genderTarget} onValueChange={(v) => patch({ genderTarget: v })}>
                <SelectTrigger className="mt-1.5" aria-label="Gender target"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEN">Men</SelectItem>
                  <SelectItem value="WOMEN">Women</SelectItem>
                  <SelectItem value="UNISEX">Unisex</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">Material</Label>
              <Input value={product.material ?? ''} onChange={(e) => patch({ material: e.target.value })} className="mt-1.5" aria-label="Material" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Season</Label>
              <Select value={product.season} onValueChange={(v) => patch({ season: v })}>
                <SelectTrigger className="mt-1.5" aria-label="Season"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['ALL', 'SPRING', 'SUMMER', 'FALL', 'WINTER'].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Occasion</Label>
              <Select value={product.occasion ?? 'EVERYDAY'} onValueChange={(v) => patch({ occasion: v })}>
                <SelectTrigger className="mt-1.5" aria-label="Occasion"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['EVERYDAY', 'WORK', 'EVENING', 'OUTDOOR', 'SPORT', 'SPECIAL'].map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground">Categories</Label>
            <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCategory(c.id)}
                  aria-pressed={product.categoryIds.includes(c.id)}
                  className={`border px-2 py-1 text-[11px] transition-colors ${
                    product.categoryIds.includes(c.id) ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
                  }`}
                >
                  {c.genderTarget[0]}·{c.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Styles</Label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {styles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleStyle(s.id)}
                  aria-pressed={product.styleIds.includes(s.id)}
                  className={`border px-2 py-1 text-[11px] transition-colors ${
                    product.styleIds.includes(s.id) ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* variants & inventory */}
        <section className="space-y-6">
          <div className="border p-6">
            <h2 className="font-display text-lg">Variants & inventory</h2>
            <p className="mt-1 text-xs text-muted-foreground">{product.variants.length} variants · {product.variants.reduce((a, v) => a + v.stock, 0)} units total</p>
            <div className="mt-4 max-h-[420px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="pb-2 font-normal">SKU</th>
                    <th className="pb-2 font-normal">Spec</th>
                    <th className="pb-2 text-right font-normal">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {product.variants.map((v) => (
                    <tr key={v.id} className="border-b last:border-b-0">
                      <td className="py-2 font-mono text-[11px]">{v.sku}{v.isDefault && <span className="ml-1 text-accent">·</span>}</td>
                      <td className="py-2 text-xs capitalize text-muted-foreground">{[v.color, v.size].filter(Boolean).join(' / ') || 'one size'}</td>
                      <td className="py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={v.stock}
                          onChange={(e) => updateStock(v, Number(e.target.value))}
                          className={`w-20 rounded border bg-transparent px-2 py-1 text-right text-xs ${v.stock <= 3 ? 'border-accent text-accent' : 'border-input'}`}
                          aria-label={`Stock for ${v.sku}`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={addVariant} className="border p-6">
            <h2 className="font-display text-lg">Add variant</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground">SKU (unique)</Label>
                <Input required value={newVariant.sku} onChange={(e) => setNewVariant((v) => ({ ...v, sku: e.target.value.toUpperCase() }))} className="mt-1.5 font-mono text-xs" aria-label="SKU" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Size (optional)</Label>
                <Input value={newVariant.size} onChange={(e) => setNewVariant((v) => ({ ...v, size: e.target.value }))} className="mt-1.5" aria-label="Size" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Colour</Label>
                <Input value={newVariant.color} onChange={(e) => setNewVariant((v) => ({ ...v, color: e.target.value }))} className="mt-1.5" aria-label="Colour" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Stock</Label>
                <Input type="number" min={0} value={newVariant.stock} onChange={(e) => setNewVariant((v) => ({ ...v, stock: Number(e.target.value) }))} className="mt-1.5" aria-label="Stock" />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={savingVariant} className="w-full">
                  {savingVariant ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />} Add
                </Button>
              </div>
            </div>
          </form>

          <div className="border p-6">
            <h2 className="font-display text-lg">Images</h2>
            <div className="mt-4 flex flex-wrap gap-3">
              {product.images.map((img) => (
                <div key={img.url} className="w-24">
                  <div className="aspect-[3/4] overflow-hidden bg-muted">
                    { }
                    <img src={img.url} alt={img.alt} width={96} height={128} className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  <p className="mt-1 truncate text-[10px] text-muted-foreground">{img.url.split('/').pop()}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
              Image uploads flow through the Cloudinary integration when configured
              (CLOUDINARY_* env vars — see DEPLOYMENT.md). Local deployments serve
              /public/images directly.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
