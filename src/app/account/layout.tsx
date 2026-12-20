import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { User2, Package, MapPin, Sparkles } from 'lucide-react';
import { apiData } from '@/lib/api';

export const metadata: Metadata = {
  title: 'My Account',
  robots: { index: false, follow: false }, // private area
};

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  // /auth/me returns { user: null } for anonymous visitors — server-side gate
  const me = await apiData<{ user: { id: string; name: string; email: string } | null }>('/api/auth/me', { user: null }, { noStore: true });
  if (!me.user) redirect('/login?next=/account');
  const user = me.user;

  const nav = [
    { href: '/account', label: 'Profile', icon: User2 },
    { href: '/account/orders', label: 'Orders', icon: Package },
    { href: '/account/addresses', label: 'Addresses', icon: MapPin },
    { href: '/account/preferences', label: 'Style profile', icon: Sparkles },
  ];

  return (
    <div className="container-page py-8 lg:py-12">
      <header className="mb-8">
        <p className="label-micro text-muted-foreground">My account</p>
        <h1 className="font-display mt-2 text-3xl tracking-tight">{user.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
      </header>
      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <nav className="border-b pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-8" aria-label="Account">
          <ul className="flex gap-6 lg:flex-col lg:gap-1">
            {nav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex items-center gap-2.5 rounded px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>{children}</div>
      </div>
    </div>
  );
}
