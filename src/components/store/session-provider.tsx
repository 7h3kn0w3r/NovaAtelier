'use client';

/**
 * Global client session state: current user, cart count, wishlist ids.
 * One provider at the root; pages read via useStoreSession().
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, bootstrapSession } from '@/lib/api-client';

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: 'CUSTOMER' | 'ADMIN';
};

type StoreSessionValue = {
  user: SessionUser | null;
  cartCount: number;
  wishlistIds: Set<string>;
  loading: boolean;
  refreshSession: () => Promise<SessionUser | null>;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  setCartCount: (n: number) => void;
  toggleWishlistLocal: (productId: string, present: boolean) => void;
};

const StoreSessionContext = createContext<StoreSessionValue | null>(null);

export function StoreSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<SessionUser | null> => {
    try {
      const res = await api.get<{ user: SessionUser | null }>('/auth/me');
      setUser(res.data.user);
      return res.data.user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const res = await api.get<{ items: { quantity: number }[] }>('/cart');
      setCartCount(res.data.items.reduce((a, i) => a + i.quantity, 0));
    } catch {
      setCartCount(0);
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    try {
      const res = await api.get<{ productIds: string[] }>('/wishlist/ids');
      setWishlistIds(new Set(res.data.productIds));
    } catch {
      setWishlistIds(new Set());
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hasCsrf = typeof document !== 'undefined' && /(?:^|;\s*)na_csrf=/.test(document.cookie);
      if (!hasCsrf) {
        await bootstrapSession();
      }
      if (cancelled) return;
      // Check session first so guests never trigger an authenticated-only 401 on /wishlist/ids
      const [currentUser] = await Promise.all([refreshSession(), refreshCart()]);
      if (cancelled) return;
      if (currentUser) {
        await refreshWishlist();
      } else {
        setWishlistIds(new Set());
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSession, refreshCart, refreshWishlist]);

  const toggleWishlistLocal = useCallback((productId: string, present: boolean) => {
    setWishlistIds((prev) => {
      const next = new Set(prev);
      if (present) next.add(productId);
      else next.delete(productId);
      return next;
    });
  }, []);

  const value = useMemo<StoreSessionValue>(
    () => ({
      user,
      cartCount,
      wishlistIds,
      loading,
      refreshSession,
      refreshCart,
      refreshWishlist,
      setCartCount,
      toggleWishlistLocal,
    }),
    [user, cartCount, wishlistIds, loading, refreshSession, refreshCart, refreshWishlist, toggleWishlistLocal],
  );

  return <StoreSessionContext.Provider value={value}>{children}</StoreSessionContext.Provider>;
}

export function useStoreSession(): StoreSessionValue {
  const ctx = useContext(StoreSessionContext);
  if (!ctx) throw new Error('useStoreSession must be used inside StoreSessionProvider');
  return ctx;
}
