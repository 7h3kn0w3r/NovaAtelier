'use client';

/** Footer newsletter capture (front-end validation only, honest feedback). */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'done'>('idle');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    // Demo store: capture is local-only (documented in README — no mailing backend)
    setState('done');
  };

  if (state === 'done') {
    return (
      <p className="mt-5 text-sm text-accent" role="status">
        Thank you — you&apos;re on the list. (Demo store: no emails are actually sent.)
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="mt-5 flex max-w-sm gap-2" aria-label="Newsletter signup">
      <Input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email address"
        className="h-10 bg-background"
        aria-label="Email address"
      />
      <Button type="submit" variant="outline" className="h-10 shrink-0">Subscribe</Button>
    </form>
  );
}
