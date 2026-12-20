'use client';

/** Admin: user directory with role & activation controls. */
import { useEffect, useState } from 'react';
import { Loader2, Shield, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api-client';
import { formatPrice, formatDate } from '@/lib/site';

type AdminUser = {
  id: string; name: string; email: string; role: string; isActive: boolean; createdAt: string;
  orderCount: number; lifetimeValue: number;
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (query = '') => {
    setLoading(true);
    try {
      const res = await api.get<AdminUser[]>(`/admin/users?pageSize=20${query ? `&q=${encodeURIComponent(query)}` : ''}`);
      setUsers(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load();   }, []);

  const update = async (user: AdminUser, data: { role?: string; isActive?: boolean }) => {
    try {
      await api.patch(`/admin/users/${user.id}`, data);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...data } : u)));
      toast.success(`${user.name} updated`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">Lifetime value counts non-cancelled orders.</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); load(q); }} className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users…" className="w-52" aria-label="Search users" />
          <Button type="submit" variant="outline">Search</Button>
        </form>
      </header>

      {loading ? (
        <div className="flex h-48 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>
      ) : (
        <div className="border overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="p-3 font-normal">User</th>
                <th className="p-3 font-normal">Since</th>
                <th className="p-3 font-normal">Orders</th>
                <th className="p-3 font-normal">LTV</th>
                <th className="p-3 font-normal">Role</th>
                <th className="p-3 text-right font-normal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="p-3">
                    <span className={u.isActive ? '' : 'text-muted-foreground line-through'}>{u.name}</span>
                    <span className="block text-[11px] text-muted-foreground">{u.email}</span>
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">{formatDate(u.createdAt)}</td>
                  <td className="p-3">{u.orderCount}</td>
                  <td className="p-3">{formatPrice(u.lifetimeValue)}</td>
                  <td className="p-3">
                    <span className={`text-xs ${u.role === 'ADMIN' ? 'text-accent' : 'text-muted-foreground'}`}>{u.role.toLowerCase()}</span>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => update(u, { role: u.role === 'ADMIN' ? 'CUSTOMER' : 'ADMIN' })}
                        aria-label={`Toggle role for ${u.name}`}
                      >
                        {u.role === 'ADMIN' ? <ShieldOff className="mr-1 h-3.5 w-3.5" /> : <Shield className="mr-1 h-3.5 w-3.5" />}
                        {u.role === 'ADMIN' ? 'Demote' : 'Promote'}
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => update(u, { isActive: !u.isActive })}>
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
