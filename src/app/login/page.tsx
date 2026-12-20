'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { AuthShell, Field, SubmitButton } from '@/components/store/auth-shell';
import { api, errorMessage } from '@/lib/api-client';
import { useStoreSession } from '@/components/store/session-provider';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refreshSession, refreshCart, refreshWishlist } = useStoreSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const next = params.get('next') ?? '/';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post<{ user: { name: string } }>('/auth/login', { email, password });
      await Promise.all([refreshSession(), refreshCart(), refreshWishlist()]);
      toast.success(`Welcome back, ${res.data.user.name.split(' ')[0]}`);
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
      title="Sign in"
      subtitle="Your bag, wishlist and recommendations — all where you left them."
      footer={
        <>
          New to Nova Atelier? <Link href={`/register${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-accent hover:underline">Create an account</Link>
          <br />
          <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-accent">Forgot your password?</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email" id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <SubmitButton loading={loading}>Sign in</SubmitButton>
      </form>
      <div className="mt-6 border bg-muted/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
        <p className="font-medium">Demo accounts (seeded):</p>
        <button
          type="button"
          className="mt-1 block text-left hover:text-accent"
          onClick={() => { setEmail('sofia@novaatelier.test'); setPassword('Demo123!'); }}
        >
          sofia@novaatelier.test / Demo123! — streetwear persona
        </button>
        <button
          type="button"
          className="mt-1 block text-left hover:text-accent"
          onClick={() => { setEmail('admin@novaatelier.test'); setPassword('Admin123!'); }}
        >
          admin@novaatelier.test / Admin123! — administrator
        </button>
      </div>
    </AuthShell>
  );
}

/** useSearchParams() requires a Suspense boundary during prerendering. */
export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex h-[60vh] items-center justify-center text-sm text-muted-foreground">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}
