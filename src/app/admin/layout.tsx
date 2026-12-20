import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LayoutDashboard, Package, ClipboardList, Star, Users, Sparkles, BadgePercent, TrendingUp } from 'lucide-react';
import { apiData } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Admin — Nova Atelier',
  robots: { index: false, follow: false }, // never index the admin area
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // server-side guard: role is re-checked by the API on every admin request
  const me = await apiData<{ user: { id: string; role: string; name: string } | null }>('/api/auth/me', { user: null }, { noStore: true });
  if (!me.user) redirect('/login?next=/admin');
  if (me.user.role !== 'ADMIN') redirect('/');

  const nav = [
    { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/admin/products', label: 'Products', icon: Package },
    { href: '/admin/orders', label: 'Orders', icon: ClipboardList },
    { href: '/admin/coupons', label: 'Coupons', icon: BadgePercent },
    { href: '/admin/analytics', label: 'Analytics', icon: TrendingUp },
    { href: '/admin/reviews', label: 'Reviews', icon: Star },
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/recommendations', label: 'Recommendations', icon: Sparkles },
  ];

  return (
    <div className="container-page py-8">
      <div className="grid gap-8 lg:grid-cols-[210px_1fr]">
        <aside>
          <div className="mb-6">
            <p className="label-micro text-accent">Admin console</p>
            <p className="font-display mt-1 text-lg">{me.user.name}</p>
          </div>
          <nav aria-label="Admin">
            <ul className="flex flex-wrap gap-1 lg:flex-col">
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
          <div className="mt-8 hidden border p-3 text-[11px] leading-relaxed text-muted-foreground lg:block">
            Revenue counts only PAID payments (COD marked paid on delivery). Every admin API call
            re-verifies your ADMIN role server-side.
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
