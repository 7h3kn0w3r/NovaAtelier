'use client';

/**
 * Fires a VIEW interaction once per product per browser session
 * (sessionStorage dedupe). Mount inside the PDP.
 */
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api-client';

export function TrackView({ productId, slug }: { productId: string; slug: string }) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const key = `na-view-${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* private mode — still track */
    }
    api.post('/interactions', { productId, eventType: 'VIEW', source: 'pdp' }).catch(() => {});
  }, [productId, slug]);
  return null;
}
