'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { AuthShell, Field, SubmitButton } from '@/components/store/auth-shell';
import { api, errorMessage } from '@/lib/api-client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<string | null>(null); // dev reset token when returned

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post<{ message: string; devResetToken?: string; devNote?: string }>('/auth/forgot-password', { email });
      toast.success(res.data.message);
      if (res.data.devResetToken) setSent(res.data.devResetToken);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email — if an account exists, we'll send reset instructions."
      footer={<Link href="/login" className="text-accent hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email" id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <SubmitButton loading={loading}>Send reset link</SubmitButton>
      </form>

      {sent && (
        <div className="mt-6 border border-accent/40 bg-accent/5 p-4 text-xs leading-relaxed">
          <p className="font-medium text-accent">Development mode — SMTP not configured</p>
          <p className="mt-1 text-muted-foreground">
            Reset token returned inline (ALLOW_RESET_TOKEN_IN_RESPONSE=true).
            In production, configure SMTP and this token is emailed instead (see DEPLOYMENT.md).
          </p>
          <Link href={`/reset-password?token=${sent}`} className="mt-2 block break-all font-medium text-accent hover:underline">
            Continue to reset form →
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
