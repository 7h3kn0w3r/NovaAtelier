'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { AuthShell, Field, SubmitButton } from '@/components/store/auth-shell';
import { api, errorMessage } from '@/lib/api-client';

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      toast.success('Password updated — sign in with your new password');
      router.push('/login');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Reset links expire after one hour and work exactly once."
      footer={<Link href="/login" className="text-accent hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={submit} className="space-y-5">
        <Field label="Reset token" id="token" required value={token} onChange={(e) => setToken(e.target.value)} className="font-mono text-xs" />
        <Field
          label="New password (8+ characters, letter & number)"
          id="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <SubmitButton loading={loading}>Update password</SubmitButton>
      </form>
    </AuthShell>
  );
}

/** useSearchParams() requires a Suspense boundary during prerendering. */
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex h-[60vh] items-center justify-center text-sm text-muted-foreground">Loading…</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
