'use client';

/** Address book: list, add, set default, delete. */
import { useEffect, useState } from 'react';
import { Loader2, MapPin, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage } from '@/lib/api-client';
import { useStoreSession } from '@/components/store/session-provider';

type Address = {
  id: string; label: string | null; fullName: string; phone: string; line1: string; line2: string | null;
  city: string; state: string | null; postalCode: string; country: string; isDefault: boolean;
};

const empty = { label: '', fullName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'EG' };

export default function AddressesPage() {
  const { user, loading: sessionLoading } = useStoreSession();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ ...empty, fullName: user?.name ?? '' });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await api.get<Address[]>('/users/me/addresses');
      setAddresses(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!sessionLoading && user) load();
    else if (!sessionLoading && !user) setLoading(false);
     
  }, [user, sessionLoading]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/users/me/addresses', {
        ...form,
        line2: form.line2 || undefined,
        state: form.state || undefined,
        label: form.label || undefined,
        isDefault: addresses.length === 0,
      });
      toast.success('Address saved');
      setAdding(false);
      setForm({ ...empty, fullName: user?.name ?? '' });
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.delete(`/users/me/addresses/${id}`);
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      toast.success('Address removed');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const makeDefault = async (id: string) => {
    try {
      await api.patch(`/users/me/addresses/${id}`, { isDefault: true });
      setAddresses((prev) => prev.map((a) => ({ ...a, isDefault: a.id === id })));
      toast.success('Default address updated');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) {
    return <div className="flex h-40 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>;
  }

  if (!user) {
    return <p className="text-sm text-muted-foreground">Please sign in to manage addresses.</p>;
  }

  return (
    <section aria-label="Address book">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Addresses</h2>
        <Button variant="outline" size="sm" onClick={() => setAdding((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> New address
        </Button>
      </div>

      {adding && (
        <form onSubmit={save} className="mt-6 grid gap-4 border p-6 sm:grid-cols-2">
          <Field label="Label (e.g. Home)" id="label" value={form.label} onChange={set('label')} />
          <Field label="Full name" id="fullName" required value={form.fullName} onChange={set('fullName')} />
          <Field label="Phone" id="phone" required type="tel" value={form.phone} onChange={set('phone')} />
          <Field label="Country (2 letters)" id="country" required value={form.country} onChange={set('country')} />
          <div className="sm:col-span-2"><Field label="Address line 1" id="line1" required value={form.line1} onChange={set('line1')} /></div>
          <div className="sm:col-span-2"><Field label="Address line 2" id="line2" value={form.line2} onChange={set('line2')} /></div>
          <Field label="City" id="city" required value={form.city} onChange={set('city')} />
          <Field label="State / governorate" id="state" value={form.state} onChange={set('state')} />
          <Field label="Postal code" id="postalCode" required value={form.postalCode} onChange={set('postalCode')} />
          <div className="flex items-end justify-end sm:col-span-2">
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save address
            </Button>
          </div>
        </form>
      )}

      {addresses.length === 0 && !adding ? (
        <div className="mt-6 border p-12 text-center">
          <MapPin className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">No saved addresses — add one for faster checkout.</p>
        </div>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} className={`border p-5 text-sm ${a.isDefault ? 'border-accent/50' : ''}`}>
              <div className="flex items-center justify-between">
                <p className="font-medium">{a.label ?? 'Address'} {a.isDefault && <span className="ml-2 text-[10px] uppercase tracking-wide text-accent">Default</span>}</p>
                <button type="button" onClick={() => remove(a.id)} aria-label={`Delete ${a.label ?? 'address'}`} className="text-muted-foreground hover:text-accent">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <address className="mt-2 not-italic leading-relaxed text-muted-foreground">
                {a.fullName}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />
                {a.city}{a.state ? `, ${a.state}` : ''} {a.postalCode}, {a.country}
              </address>
              {!a.isDefault && (
                <button type="button" onClick={() => makeDefault(a.id)} className="label-micro mt-3 text-muted-foreground hover:text-accent">
                  Make default
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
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
