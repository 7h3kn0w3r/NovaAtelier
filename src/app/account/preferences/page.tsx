'use client';

/**
 * Style profile: live-editable preference surface (same model the style
 * quiz writes). Changing anything here immediately reshapes recommendations.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api-client';
import { useStoreSession } from '@/components/store/session-provider';
import { colorMeta, STYLE_OPTIONS } from '@shared/constants';
import { formatPrice } from '@/lib/site';

type ApiPreferences = {
  styles: ({ id: string; name: string; slug: string } | string)[];
  colors: string[];
  brands: ({ id: string; name: string; slug: string } | string)[];
  budgetMin: number | null;
  budgetMax: number | null;
  categories: ({ id: string; name: string; slug: string } | string)[];
  occasions: string[];
  seasons: string[];
  gender: string | null;
  sizes: { type: string; value: string }[];
};

type Preferences = {
  styles: string[];
  colors: string[];
  brands: string[];
  budgetMin: number | null;
  budgetMax: number | null;
  categories: string[];
  occasions: string[];
  seasons: string[];
  gender: string | null;
  sizes: { type: string; value: string }[];
};

function normalizePreferences(p: ApiPreferences): Preferences {
  const toSlugs = (arr: ({ slug: string } | string)[]) =>
    [...new Set((arr ?? []).map((x) => (typeof x === 'string' ? x : x.slug)).filter(Boolean))];
  return {
    styles: toSlugs(p.styles),
    colors: p.colors ?? [],
    brands: toSlugs(p.brands),
    budgetMin: p.budgetMin ?? null,
    budgetMax: p.budgetMax ?? null,
    categories: toSlugs(p.categories),
    occasions: p.occasions ?? [],
    seasons: p.seasons ?? [],
    gender: p.gender ?? null,
    sizes: p.sizes ?? [],
  };
}

const BUDGETS = [
  { label: 'Under $60', min: 0, max: 6000 },
  { label: '$60 – $140', min: 6000, max: 14000 },
  { label: '$140 – $250', min: 14000, max: 25000 },
  { label: '$250+', min: 25000, max: 60000 },
  { label: 'No limit', min: null, max: null },
];

export default function PreferencesPage() {
  const { user, loading: sessionLoading } = useStoreSession();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [brands, setBrands] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; slug: string; genderTarget: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [budgetIdx, setBudgetIdx] = useState(4);

  useEffect(() => {
    Promise.all([
      api.get<ApiPreferences>('/users/me/preferences').then((r) => normalizePreferences(r.data)).catch(() => null),
      api.get<{ id: string; name: string; slug: string }[]>('/brands').then((r) => r.data),
      api.get<{ id: string; name: string; slug: string; genderTarget: string }[]>('/categories').then((r) => r.data),
    ]).then(([p, b, c]) => {
      setPrefs(p);
      setBrands(b);
      setCategories(c);
      if (p?.budgetMax != null) {
        const idx = BUDGETS.findIndex((x) => x.max === p.budgetMax);
        if (idx >= 0) setBudgetIdx(idx);
      }
    });
  }, []);

  if (sessionLoading || prefs === null) {
    return <div className="flex h-40 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading your style profile…</div>;
  }

  const styleSlugs = new Set(prefs.styles);
  const brandSlugs = new Set(prefs.brands);
  const categorySlugs = new Set(prefs.categories);
  const sizesByType = Object.fromEntries(['TOPS', 'BOTTOMS', 'SHOES'].map((t) => [t, prefs.sizes.filter((s) => s.type === t).map((s) => s.value)[0] ?? null]));

  const toggle = (key: 'styles' | 'colors' | 'brands' | 'categories' | 'occasions', value: string, max = 99) => {
    const current = prefs[key];
    const exists = current.includes(value);
    if (!exists && current.length >= max) return;
    const next = exists ? current.filter((v) => v !== value) : [...current, value];
    setPrefs({ ...prefs, [key]: next });
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put<ApiPreferences>('/users/me/preferences', {
        styles: prefs.styles,
        colors: prefs.colors,
        brands: prefs.brands,
        budgetMin: BUDGETS[budgetIdx].min ?? undefined,
        budgetMax: BUDGETS[budgetIdx].max ?? undefined,
        categories: prefs.categories,
        occasions: prefs.occasions,
        seasons: prefs.seasons,
        gender: prefs.gender ?? undefined,
        sizes: [
          ...(sizesByType.TOPS ? [{ type: 'TOPS', value: sizesByType.TOPS }] : []),
          ...(sizesByType.BOTTOMS ? [{ type: 'BOTTOMS', value: sizesByType.BOTTOMS }] : []),
          ...(sizesByType.SHOES ? [{ type: 'SHOES', value: sizesByType.SHOES }] : []),
        ],
      });
      setPrefs(normalizePreferences(res.data));
      toast.success('Style profile saved — recommendations updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-2xl" aria-label="Style profile">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display flex items-center gap-2 text-2xl"><Sparkles className="h-5 w-5 text-accent" /> Style profile</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The declared half of your taste model — the behavioural half is learned from your activity.
          </p>
        </div>
      </div>

      <div className="mt-8 space-y-10">
        <Group title="Styles">
          <div className="flex flex-wrap gap-2">
            {STYLE_OPTIONS.map((s) => (
              <Chip key={s.key} active={styleSlugs.has(s.key)} onClick={() => toggle('styles', s.key, 5)}>{s.label}</Chip>
            ))}
          </div>
        </Group>

        <Group title="Colours">
          <div className="flex flex-wrap gap-2.5">
            {['black', 'white', 'ivory', 'grey', 'charcoal', 'beige', 'camel', 'brown', 'olive', 'sage', 'navy', 'denim', 'burgundy', 'red', 'pink', 'blush', 'rust', 'mustard', 'green', 'lavender'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => toggle('colors', c, 10)}
                aria-pressed={prefs.colors.includes(c)}
                aria-label={colorMeta(c).name}
                title={colorMeta(c).name}
                className={`h-8 w-8 rounded-full border transition-all ${
                  prefs.colors.includes(c) ? 'border-accent ring-2 ring-ring ring-offset-2 ring-offset-background' : 'border-border hover:border-foreground/40'
                }`}
                style={{ backgroundColor: colorMeta(c).hex }}
              />
            ))}
          </div>
        </Group>

        <Group title="Brands">
          <div className="flex flex-wrap gap-2">
            {brands.map((b) => (
              <Chip key={b.id} active={brandSlugs.has(b.slug)} onClick={() => toggle('brands', b.slug, 6)}>{b.name}</Chip>
            ))}
          </div>
        </Group>

        <Group title="Budget">
          <div className="flex flex-wrap gap-2">
            {BUDGETS.map((b, i) => (
              <Chip key={b.label} active={budgetIdx === i} onClick={() => setBudgetIdx(i)}>
                {b.label}{b.max != null ? ` · ≤ ${formatPrice(b.max)}` : ''}
              </Chip>
            ))}
          </div>
        </Group>

        <Group title="Shopping section">
          <div className="flex gap-2">
            {['MEN', 'WOMEN', null].map((g) => (
              <Chip key={g ?? 'all'} active={prefs.gender === g} onClick={() => setPrefs({ ...prefs, gender: g })} className="capitalize">
                {g ? g.toLowerCase() : 'everywhere'}
              </Chip>
            ))}
          </div>
        </Group>

        <Group title="Favourite categories">
          <div className="flex max-w-xl flex-wrap gap-2">
            {categories.slice(0, 20).map((c) => (
              <Chip key={c.id} active={categorySlugs.has(c.slug)} onClick={() => toggle('categories', c.slug, 8)}>{c.name}</Chip>
            ))}
          </div>
        </Group>

        <Group title="Sizes">
          <div className="grid gap-4 sm:grid-cols-3">
            {(['TOPS', 'BOTTOMS', 'SHOES'] as const).map((type) => {
              const options = type === 'TOPS' ? ['XS', 'S', 'M', 'L', 'XL', 'XXL'] : type === 'BOTTOMS' ? ['28', '30', '32', '34', '36', '38'] : ['37', '38', '39', '40', '41', '42', '43', '44'];
              const current = sizesByType[type];
              return (
                <div key={type}>
                  <p className="label-micro mb-2 text-muted-foreground">{type === 'SHOES' ? 'Shoes (EU)' : type}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {options.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPrefs((p) => p ? ({
                          ...p,
                          sizes: [
                            ...p.sizes.filter((x) => x.type !== type),
                            ...(current === s ? [] : [{ type, value: s }]),
                          ],
                        }) : p)}
                        aria-pressed={current === s}
                        className={`min-w-9 border px-2 py-1.5 text-xs transition-colors ${
                          current === s ? 'border-accent bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Group>

        <Group title="Occasions">
          <div className="flex flex-wrap gap-2">
            {['EVERYDAY', 'WORK', 'EVENING', 'OUTDOOR', 'SPORT', 'SPECIAL'].map((o) => (
              <Chip key={o} active={prefs.occasions.includes(o)} onClick={() => toggle('occasions', o, 3)} className="capitalize">
                {o.toLowerCase()}
              </Chip>
            ))}
          </div>
        </Group>
      </div>

      <div className="mt-10 flex items-center gap-3 border-t pt-6">
        <Button onClick={save} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save profile
        </Button>
        <Link href="/style-quiz" className="text-sm text-muted-foreground hover:text-accent">Retake the full quiz →</Link>
      </div>
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="label-micro mb-3 text-foreground/80">{title}</h3>
      {children}
    </div>
  );
}

function Chip({ active, onClick, children, className = '' }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`border px-3.5 py-2 text-sm transition-colors ${className} ${
        active ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
      }`}
    >
      {children}
    </button>
  );
}
