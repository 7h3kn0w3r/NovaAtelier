'use client';

/**
 * Checkout: shipping address (saved or new) + payment method + coupon.
 * Prices, stock, discounts and payment authorization are revalidated by
 * the backend inside a transaction — what you see here is a preview, not
 * the authority.
 *
 * Payment methods:
 *  - COD: cash on delivery (payment captured when the admin marks the
 *    order delivered).
 *  - SIM_CARD: a clearly-labeled SIMULATION of an online card charge.
 *    No real gateway, no real money. Test cards are shown inline; the
 *    number/CVC are validated and authorized by the API's simulated
 *    gateway and NEVER persisted (only the last 4 digits inside the
 *    transaction reference).
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, Check, BadgePercent, CreditCard, Banknote, FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice } from '@/lib/site';
import { useStoreSession } from '@/components/store/session-provider';

type Address = {
  id: string; label: string | null; fullName: string; phone: string; line1: string; line2: string | null;
  city: string; state: string | null; postalCode: string; country: string; isDefault: boolean;
};

type Cart = {
  items: { id: string; product: { name: string; image: string | null; slug: string }; variant: { color: string | null; size: string | null }; quantity: number; lineTotal: number }[];
  totals: { subtotal: number; shippingFee: number; total: number; itemCount: number };
};

type CouponPreview = {
  code: string; description: string | null; type: string; value: number;
  discount: number; subtotal: number; totalAfterDiscount: number;
};

const TEST_CARDS = [
  { number: '4242 4242 4242 4242', label: 'Approved' },
  { number: '4000 0000 0000 0002', label: 'Declined (card_declined)' },
  { number: '4000 0000 0000 9995', label: 'Declined (insufficient funds)' },
];

export default function CheckoutPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useStoreSession();
  const [cart, setCart] = useState<Cart | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<string>('new');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'SIM_CARD'>('COD');
  const [placing, setPlacing] = useState(false);
  const [form, setForm] = useState({
    fullName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'EG',
  });
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvc: '' });

  // coupon state: code input + validated preview (backend is the authority)
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<CouponPreview | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace(`/login?next=/checkout`);
      return;
    }
    (async () => {
      try {
        const [cartRes, addrRes] = await Promise.all([
          api.get<Cart>('/cart'),
          api.get<Address[]>('/users/me/addresses'),
        ]);
        setCart(cartRes.data);
        setAddresses(addrRes.data);
        if (addrRes.data.length > 0) setSelectedAddress(addrRes.data.find((a) => a.isDefault)?.id ?? addrRes.data[0].id);
        const profile = await api.get<{ profile: { firstName: string | null; lastName: string | null; phone: string | null } | null }>('/users/me/profile');
        setForm((f) => ({
          ...f,
          fullName: user.name,
          phone: profile.data?.profile?.phone ?? f.phone,
        }));
      } catch (err) {
        toast.error(errorMessage(err));
      }
    })();
  }, [user, sessionLoading, router]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const setCardField = (key: keyof typeof card) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setCard((c) => ({ ...c, [key]: e.target.value }));

  const previewDiscount = coupon ? coupon.discount : 0;
  const previewTotal = cart ? cart.totals.subtotal + cart.totals.shippingFee - previewDiscount : 0;

  const applyCoupon = async () => {
    if (!cart || !couponInput.trim()) return;
    setCouponChecking(true);
    try {
      const res = await api.post<CouponPreview>('/coupons/validate', {
        code: couponInput.trim(),
        subtotal: cart.totals.subtotal,
      });
      setCoupon(res.data);
      toast.success(`${res.data.code} applied — ${formatPrice(res.data.discount)} off`);
    } catch (err) {
      setCoupon(null);
      toast.error(errorMessage(err));
    } finally {
      setCouponChecking(false);
    }
  };

  const removeCoupon = () => {
    setCoupon(null);
    setCouponInput('');
  };

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cart || cart.items.length === 0) return;
    setPlacing(true);
    try {
      const payload = {
        paymentMethod,
        ...(paymentMethod === 'SIM_CARD'
          ? { card: { number: card.number.replace(/\s+/g, ''), name: card.name, expiry: card.expiry, cvc: card.cvc } }
          : {}),
        ...(coupon ? { couponCode: coupon.code } : {}),
        ...(selectedAddress === 'new'
          ? {
              address: {
                fullName: form.fullName, phone: form.phone, line1: form.line1, line2: form.line2 || undefined,
                city: form.city, state: form.state || undefined, postalCode: form.postalCode,
                country: form.country.toUpperCase().slice(0, 2),
              },
            }
          : { addressId: selectedAddress }),
      };
      const res = await api.post<{ orderNumber: string }>('/orders/checkout', payload);
      toast.success(paymentMethod === 'SIM_CARD'
        ? 'Payment approved (simulation) — order confirmed'
        : 'Order placed — pay on delivery');
      router.push(`/order-confirmation/${res.data.orderNumber}`);
    } catch (err) {
      toast.error(errorMessage(err));
      // stock/price/payment may have changed — reload cart
      try {
        const cartRes = await api.get<Cart>('/cart');
        setCart(cartRes.data);
        if (cartRes.data.items.length === 0 || cartRes.data.totals.subtotal !== cart.totals.subtotal) {
          removeCoupon();
        }
      } catch { /* noop */ }
    } finally {
      setPlacing(false);
    }
  };

  if (sessionLoading || !cart) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Preparing checkout…
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container-page py-20 text-center">
        <p className="font-display text-3xl">Nothing to check out</p>
        <Link href="/" className="label-micro mt-6 inline-block text-accent hover:underline">Back to the store</Link>
      </div>
    );
  }

  return (
    <div className="container-page py-8 lg:py-12">
      <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Checkout</h1>

      <form onSubmit={placeOrder} className="mt-10 grid gap-12 lg:grid-cols-[1fr_360px]">
        <div className="space-y-10">
          {/* address */}
          <section aria-label="Shipping address">
            <h2 className="font-display text-xl">Shipping address</h2>
            {addresses.length > 0 && (
              <RadioGroup
                value={selectedAddress}
                onValueChange={setSelectedAddress}
                className="mt-4 space-y-3"
                aria-label="Choose shipping address"
              >
                {addresses.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-start gap-3 border p-4 text-sm transition-colors has-[button[data-state=checked]]:border-accent">
                    <RadioGroupItem value={a.id} className="mt-0.5" aria-label={`Deliver to ${a.label ?? a.city}`} />
                    <span>
                      <span className="font-medium">{a.label ?? 'Address'} · {a.city}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {a.fullName} — {a.line1}, {a.city} {a.postalCode}, {a.country}
                      </span>
                    </span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-3 border border-dashed p-4 text-sm transition-colors has-[button[data-state=checked]]:border-accent">
                  <RadioGroupItem value="new" aria-label="Use a new address" />
                  Deliver to a new address
                </label>
              </RadioGroup>
            )}

            {selectedAddress === 'new' && (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Full name" id="fullName" required value={form.fullName} onChange={set('fullName')} autoComplete="name" />
                <Field label="Phone" id="phone" required type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" />
                <div className="sm:col-span-2">
                  <Field label="Address line 1" id="line1" required value={form.line1} onChange={set('line1')} autoComplete="address-line1" />
                </div>
                <div className="sm:col-span-2">
                  <Field label="Address line 2 (optional)" id="line2" value={form.line2} onChange={set('line2')} autoComplete="address-line2" />
                </div>
                <Field label="City" id="city" required value={form.city} onChange={set('city')} autoComplete="address-level2" />
                <Field label="State / governorate" id="state" value={form.state} onChange={set('state')} autoComplete="address-level1" />
                <Field label="Postal code" id="postalCode" required value={form.postalCode} onChange={set('postalCode')} autoComplete="postal-code" />
                <Field label="Country code (2 letters)" id="country" required value={form.country} onChange={set('country')} autoComplete="country" />
              </div>
            )}
          </section>

          {/* payment */}
          <section aria-label="Payment method">
            <h2 className="font-display text-xl">Payment</h2>
            <RadioGroup
              value={paymentMethod}
              onValueChange={(v) => setPaymentMethod(v as 'COD' | 'SIM_CARD')}
              className="mt-4 space-y-3"
              aria-label="Choose payment method"
            >
              <label className="flex cursor-pointer items-start gap-3 border p-4 text-sm transition-colors has-[button[data-state=checked]]:border-accent">
                <RadioGroupItem value="COD" className="mt-0.5" aria-label="Cash on delivery" />
                <span className="flex-1">
                  <span className="flex items-center gap-2 font-medium"><Banknote className="h-4 w-4" /> Cash on delivery</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Pay in cash when your order arrives.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 border p-4 text-sm transition-colors has-[button[data-state=checked]]:border-accent">
                <RadioGroupItem value="SIM_CARD" className="mt-0.5" aria-label="Simulated card payment" />
                <span className="flex-1">
                  <span className="flex items-center gap-2 font-medium"><CreditCard className="h-4 w-4" /> Card <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"><FlaskConical className="h-3 w-3" /> Simulation</span></span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    A simulated online card charge — no real gateway, no real money, nothing sensitive stored.
                  </span>
                </span>
              </label>
            </RadioGroup>

            {paymentMethod === 'SIM_CARD' && (
              <div className="mt-4 border border-dashed p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Simulated gateway — test cards</p>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {TEST_CARDS.map((t) => (
                    <li key={t.number}>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{t.number}</code> — {t.label}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Card number" id="cardNumber" required inputMode="numeric" value={card.number}
                      onChange={setCardField('number')} placeholder="4242 4242 4242 4242" autoComplete="cc-number" />
                  </div>
                  <Field label="Name on card" id="cardName" required value={card.name} onChange={setCardField('name')} autoComplete="cc-name" />
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Expiry (MM/YY)" id="cardExpiry" required value={card.expiry} onChange={setCardField('expiry')} placeholder="12/29" autoComplete="cc-exp" />
                    <Field label="CVC" id="cardCvc" required inputMode="numeric" value={card.cvc} onChange={setCardField('cvc')} placeholder="123" autoComplete="cc-csc" />
                  </div>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  The API validates the Luhn checksum and expiry, then simulates authorization deterministically.
                  Declines return HTTP 402 and no order is created. Only the last four digits are ever recorded
                  (inside the transaction reference).
                </p>
              </div>
            )}
          </section>
        </div>

        {/* summary */}
        <aside className="h-fit border p-6 lg:sticky lg:top-28">
          <h2 className="font-display text-xl">Your order</h2>
          <ul className="mt-4 space-y-4">
            {cart.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 text-sm">
                <span className="relative aspect-[3/4] w-12 shrink-0 overflow-hidden bg-muted">
                  { }
                  <img src={item.product.image ?? `/images/products/${item.product.slug}.svg`} alt="" width={96} height={128} className="h-full w-full object-cover" />
                </span>
                <span className="flex-1">
                  <span className="block leading-snug">{item.product.name}</span>
                  <span className="block text-xs capitalize text-muted-foreground">
                    {[item.variant.color, item.variant.size].filter(Boolean).join(' · ') || 'One size'} × {item.quantity}
                  </span>
                </span>
                <span>{formatPrice(item.lineTotal)}</span>
              </li>
            ))}
          </ul>

          {/* coupon */}
          <div className="mt-5 border-t pt-4">
            {coupon ? (
              <div className="flex items-center justify-between gap-3 rounded-sm border border-accent/40 bg-accent/5 px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <BadgePercent className="h-4 w-4 text-accent" />
                  <span>
                    <span className="font-medium">{coupon.code}</span>
                    <span className="block text-xs text-muted-foreground">{coupon.description}</span>
                  </span>
                </span>
                <button type="button" onClick={removeCoupon} className="text-xs text-muted-foreground underline hover:text-foreground">
                  Remove
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Coupon code (e.g. WELCOME10)"
                  className="h-9 text-sm"
                  aria-label="Coupon code"
                />
                <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={applyCoupon} disabled={couponChecking || !couponInput.trim()}>
                  {couponChecking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
                </Button>
              </div>
            )}
          </div>

          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(cart.totals.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{cart.totals.shippingFee === 0 ? 'Complimentary' : formatPrice(cart.totals.shippingFee)}</dd></div>
            {coupon && (
              <div className="flex justify-between text-accent"><dt>Discount ({coupon.code})</dt><dd>−{formatPrice(previewDiscount)}</dd></div>
            )}
            <div className="flex justify-between border-t pt-2 text-base font-medium"><dt>Total</dt><dd>{formatPrice(previewTotal)}</dd></div>
          </dl>
          <Button type="submit" size="lg" className="mt-6 w-full text-sm" disabled={placing}>
            {placing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {paymentMethod === 'SIM_CARD' ? 'Pay (simulated)' : 'Place order'} · {formatPrice(previewTotal)}
          </Button>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
            Stock, prices, coupons and payment authorization are re-validated server-side at the moment
            of purchase — overselling and price tampering are impossible.
          </p>
        </aside>
      </form>
    </div>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  const { label, ...rest } = props;
  return (
    <div>
      <Label htmlFor={rest.id} className="text-xs text-muted-foreground">{label}</Label>
      <Input {...rest} className="mt-1.5" aria-label={label} />
    </div>
  );
}
