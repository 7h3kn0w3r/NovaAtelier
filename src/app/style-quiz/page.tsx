'use client';

/**
 * Style quiz: multi-step onboarding questionnaire that seeds the user's
 * preference profile (content-based recommendations initial signal).
 * All answers are optional; skip any question.
 */
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api-client';
import { useStoreSession } from '@/components/store/session-provider';
import { colorMeta, STYLE_OPTIONS } from '@shared/constants';
import { formatPrice } from '@/lib/site';

type Brand = { id: string; name: string; slug: string };
type Category = { id: string; name: string; slug: string; genderTarget: string };

const OCCASIONS = [
  { key: 'EVERYDAY', label: 'Everyday', hint: 'Workhorse pieces' },
  { key: 'WORK', label: 'Work', hint: 'Office-ready' },
  { key: 'EVENING', label: 'Evening', hint: 'After dark' },
  { key: 'OUTDOOR', label: 'Outdoor', hint: 'Weather first' },
  { key: 'SPORT', label: 'Sport', hint: 'Training days' },
  { key: 'SPECIAL', label: 'Special', hint: 'The big occasions' },
];

const BUDGETS = [
  { label: 'Under $60', min: 0, max: 6000 },
  { label: '$60 – $140', min: 6000, max: 14000 },
  { label: '$140 – $250', min: 14000, max: 25000 },
  { label: '$250+', min: 25000, max: 60000 },
  { label: 'No limit', min: null, max: null },
];

const TOP_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const BOTTOM_SIZES = ['28', '30', '32', '34', '36', '38'];
const SHOE_SIZES = ['37', '38', '39', '40', '41', '42', '43', '44'];

const COLORS = [
  'black', 'white', 'ivory', 'grey', 'charcoal', 'beige', 'camel', 'brown',
  'olive', 'sage', 'navy', 'denim', 'burgundy', 'red', 'pink', 'blush', 'rust', 'mustard', 'green',
];

export default function StyleQuizPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useStoreSession();
  const [step, setStep] = useState(0);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);

  // answers
  const [styles, setStyles] = useState<string[]>([]);
  const [colors, setColors] = useState<string[]>([]);
  const [brandSlugs, setBrandSlugs] = useState<string[]>([]);
  const [budget, setBudget] = useState<number>(3);
  const [gender, setGender] = useState<string | null>(null);
  const [categorySlugs, setCategorySlugs] = useState<string[]>([]);
  const [occasions, setOccasions] = useState<string[]>([]);
  const [topSize, setTopSize] = useState<string | null>(null);
  const [bottomSize, setBottomSize] = useState<string | null>(null);
  const [shoeSize, setShoeSize] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<Brand[]>('/brands').then((r) => r.data),
      api.get<Category[]>('/categories').then((r) => r.data),
    ])
      .then(([b, c]) => {
        setBrands(b);
        setCategories(c);
      })
      .catch(() => toast.error('Could not load quiz options'));
  }, []);

  const steps = useMemo(() => [
    { title: 'Your aesthetic', caption: 'Pick the styles you actually wear — not the ones you aspire to.' },
    { title: 'Your palette', caption: 'Colours you reach for again and again.' },
    { title: 'Your houses', caption: 'Brands you already trust.' },
    { title: 'Your budget', caption: 'We never recommend above what you want to spend.' },
    { title: 'Your sections & sizes', caption: 'Where you shop and what fits — never required, always optional.' },
    { title: 'Your occasions', caption: 'What you dress for most.' },
  ], []);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string, max = 99) => {
    if (list.includes(value)) setList(list.filter((v) => v !== value));
    else if (list.length < max) setList([...list, value]);
  };

  const save = async () => {
    if (!user) {
      toast.info('Sign in first — your answers live with your account');
      router.push('/login?next=/style-quiz');
      return;
    }
    setSaving(true);
    try {
      await api.put('/users/me/preferences', {
        styles,
        colors,
        brands: brandSlugs,
        budgetMin: BUDGETS[budget].min ?? undefined,
        budgetMax: BUDGETS[budget].max ?? undefined,
        gender: gender ?? undefined,
        categories: categorySlugs,
        occasions,
        sizes: [
          ...(topSize ? [{ type: 'TOPS', value: topSize }] : []),
          ...(bottomSize ? [{ type: 'BOTTOMS', value: bottomSize }] : []),
          ...(shoeSize ? [{ type: 'SHOES', value: shoeSize }] : []),
        ],
      });
      toast.success('Style profile saved — your recommendations just got sharper');
      router.push('/account/preferences');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const canNext = true; // every question is optional by design

  return (
    <div className="container-page max-w-3xl py-10 lg:py-16">
      <div className="flex items-center gap-3 text-accent">
        <Sparkles className="h-5 w-5" />
        <p className="label-micro">The style quiz · {step + 1}/{steps.length}</p>
      </div>
      <h1 className="font-display mt-3 text-3xl tracking-tight sm:text-4xl">{steps[step].title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{steps[step].caption}</p>

      <div className="mt-4 flex gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s.title} className={`h-0.5 flex-1 transition-colors ${i <= step ? 'bg-accent' : 'bg-border'}`} />
        ))}
      </div>

      <div className="mt-10 min-h-[320px]">
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {STYLE_OPTIONS.map((style) => {
              const active = styles.includes(style.key);
              return (
                <button
                  key={style.key}
                  type="button"
                  onClick={() => toggle(styles, setStyles, style.key, 5)}
                  aria-pressed={active}
                  className={`flex items-start justify-between border p-5 text-left transition-all hover:border-accent/60 ${
                    active ? 'border-accent bg-accent/5' : 'border-border'
                  }`}
                >
                  <span>
                    <span className="font-display text-lg">{style.label}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{style.description}</span>
                  </span>
                  {active && <Check className="h-4 w-4 shrink-0 text-accent" />}
                </button>
              );
            })}
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-wrap gap-3">
            {COLORS.map((c) => {
              const active = colors.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggle(colors, setColors, c, 8)}
                  aria-pressed={active}
                  aria-label={colorMeta(c).name}
                  title={colorMeta(c).name}
                  className={`flex flex-col items-center gap-2 rounded-full border p-2 transition-all ${
                    active ? 'border-accent ring-2 ring-ring' : 'border-transparent hover:border-border'
                  }`}
                >
                  <span className="h-10 w-10 rounded-full border border-border" style={{ backgroundColor: colorMeta(c).hex }} />
                </button>
              );
            })}
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-wrap gap-2.5">
            {brands.map((b) => {
              const active = brandSlugs.includes(b.slug);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggle(brandSlugs, setBrandSlugs, b.slug, 6)}
                  aria-pressed={active}
                  className={`border px-4 py-2.5 text-sm transition-colors ${
                    active ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
                  }`}
                >
                  {b.name}
                </button>
              );
            })}
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {BUDGETS.map((b, i) => (
              <button
                key={b.label}
                type="button"
                onClick={() => setBudget(i)}
                aria-pressed={budget === i}
                className={`border px-5 py-4 text-left text-sm transition-colors ${
                  budget === i ? 'border-accent bg-accent/5' : 'border-border hover:border-foreground/40'
                }`}
              >
                <span className="flex items-center justify-between">
                  {b.label}
                  {budget === i && <Check className="h-4 w-4 text-accent" />}
                </span>
                {b.max != null && <span className="mt-1 block text-xs text-muted-foreground">up to {formatPrice(b.max)}</span>}
              </button>
            ))}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-8">
            <div>
              <p className="label-micro mb-3 text-muted-foreground">I mostly shop</p>
              <div className="flex gap-2.5">
                {['MEN', 'WOMEN', null].map((g) => (
                  <button
                    key={g ?? 'all'}
                    type="button"
                    onClick={() => setGender(g)}
                    aria-pressed={gender === g}
                    className={`border px-5 py-2.5 text-sm capitalize transition-colors ${
                      gender === g ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
                    }`}
                  >
                    {g ? g.toLowerCase() : 'everywhere'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="label-micro mb-3 text-muted-foreground">Categories I love</p>
              <div className="flex max-w-xl flex-wrap gap-2">
                {categories
                  .filter((c) => !gender || c.genderTarget === gender || c.genderTarget === 'UNISEX')
                  .slice(0, 18)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggle(categorySlugs, setCategorySlugs, c.slug, 8)}
                      aria-pressed={categorySlugs.includes(c.slug)}
                      className={`border px-3 py-1.5 text-xs transition-colors ${
                        categorySlugs.includes(c.slug) ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-foreground/40'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
              </div>
            </div>
            <div className="grid gap-6 sm:grid-cols-3">
              {[
                { label: 'Tops size', list: TOP_SIZES, value: topSize, set: setTopSize },
                { label: 'Bottoms size', list: BOTTOM_SIZES, value: bottomSize, set: setBottomSize },
                { label: 'Shoe size (EU)', list: SHOE_SIZES, value: shoeSize, set: setShoeSize },
              ].map((group) => (
                <div key={group.label}>
                  <p className="label-micro mb-3 text-muted-foreground">{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.list.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => group.set(group.value === s ? null : s)}
                        aria-pressed={group.value === s}
                        className={`min-w-9 border px-2 py-1.5 text-xs transition-colors ${
                          group.value === s ? 'border-accent bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {OCCASIONS.map((o) => {
              const active = occasions.includes(o.key);
              return (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => toggle(occasions, setOccasions, o.key, 3)}
                  aria-pressed={active}
                  className={`flex items-center justify-between border px-5 py-4 text-left transition-colors ${
                    active ? 'border-accent bg-accent/5' : 'border-border hover:border-foreground/40'
                  }`}
                >
                  <span>
                    <span className="text-sm">{o.label}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{o.hint}</span>
                  </span>
                  {active && <Check className="h-4 w-4 text-accent" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-10 flex items-center justify-between border-t pt-6">
        <div>
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          ) : (
            <Link href="/" className="text-sm text-muted-foreground hover:text-accent">Skip the quiz</Link>
          )}
        </div>
        {step < steps.length - 1 ? (
          <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
            Continue <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        ) : (
          <Button onClick={save} disabled={saving || sessionLoading}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save my style profile
          </Button>
        )}
      </div>

      <p className="mt-6 text-[11px] leading-relaxed text-muted-foreground">
        Everything here is optional and never required for basic recommendations. Your profile also
        learns from what you view, wishlist and buy — you can update or reset it anytime under
        Account → Style profile.
      </p>
    </div>
  );
}
