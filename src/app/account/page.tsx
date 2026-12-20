import { apiData } from '@/lib/api';
import { formatDate } from '@/lib/site';
import Link from 'next/link';

export default async function AccountProfilePage() {
  const profile = await apiData<{
    email: string; name: string; role: string;
    profile: { firstName: string | null; lastName: string | null; phone: string | null; marketingOptIn: boolean; memberSince: string } | null;
  }>('/api/users/me/profile', { email: '', name: '', role: '', profile: null }, { noStore: true });

  return (
    <section className="max-w-xl" aria-label="Profile details">
      <h2 className="font-display text-2xl">Profile</h2>
      <dl className="mt-6 space-y-4 text-sm">
        <Row label="Name" value={profile.name} />
        <Row label="Email" value={profile.email} />
        <Row label="Phone" value={profile.profile?.phone ?? '—'} />
        <Row label="Marketing emails" value={profile.profile?.marketingOptIn ? 'Opted in' : 'Opted out'} />
        <Row label="Member since" value={profile.profile?.memberSince ? formatDate(profile.profile.memberSince) : '—'} />
      </dl>
      <div className="mt-8 border-t pt-6 text-sm text-muted-foreground">
        <p>
          Profile fields are editable via the API (<code className="text-xs">PATCH /users/me/profile</code>);
          the demo UI focuses on the shopping surfaces. Password reset lives{' '}
          <Link href="/forgot-password" className="text-accent hover:underline">here</Link>.
        </p>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between border-b pb-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
