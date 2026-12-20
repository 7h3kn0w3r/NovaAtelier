'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { AuthShell, Field, SubmitButton } from '@/components/store/auth-shell';
import { api, errorMessage } from '@/lib/api-client';
import { useStoreSession } from '@/components/store/session-provider';

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refreshSession, refreshCart, refreshWishlist } = useStoreSession();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const next = params.get('next') ?? '/';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post<{ user: { name: string } }>('/auth/register', form);
      await Promise.all([refreshSession(), refreshCart(), refreshWishlist()]);
      toast.success(`Welcome to Nova Atelier, ${res.data.user.name.split(' ')[0]}`);
      router.push(next);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create account"
      subtitle="One account for your bag, wishlist, orders — and recommendations that actually fit."
      footer={
        <>
          Already have an account? <Link href={`/login${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-accent hover:underline">Sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-5">
        <Field label="Full name" id="name" required minLength={2} autoComplete="name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <Field label="Email" id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
        <Field
          label="Password (8+ characters, letter & number)"
          id="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        />
        <SubmitButton loading={loading}>Create account</SubmitButton>
      </form>
      <p className="mt-6 text-[11px] leading-relaxed text-muted-foreground">
        After signing up, take the <Link href="/style-quiz" className="text-accent hover:underline">style quiz</Link> — 2 minutes that
        make every recommendation yours.
      </p>
    </AuthShell>
  );
}

/** useSearchParams() requires a Suspense boundary during prerendering. */
export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="flex h-[60vh] items-center justify-center text-sm text-muted-foreground">Loading…</div>}>
      <RegisterForm />
    </Suspense>
  );
}
