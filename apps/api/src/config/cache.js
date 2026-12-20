/**
 * Cache layer with a Redis-compatible async interface and a clean
 * in-memory fallback (the documented default when REDIS_URL is unset).
 *
 * Swap-in point for a real Redis client (ioredis) in multi-instance
 * deployments: keep the method signatures (get/set/del/keys/wrap/stats).
 */
import { env } from './env.js';

const MAX_ENTRIES = 2000;

const store = new Map(); // key -> { value, expiresAt }
const stats = { hits: 0, misses: 0, sets: 0, evictions: 0 };

function sweep() {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) store.delete(key);
  }
}

export const cache = {
  driver: env.redisUrl ? 'memory (Redis URL set but not wired — see DEPLOYMENT.md)' : 'memory',

  async get(key) {
    const entry = store.get(key);
    if (!entry) {
      stats.misses += 1;
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      store.delete(key);
      stats.misses += 1;
      return null;
    }
    stats.hits += 1;
    return entry.value;
  },

  async set(key, value, ttlSeconds = env.cacheTtlSeconds) {
    if (store.size >= MAX_ENTRIES) {
      sweep();
      if (store.size >= MAX_ENTRIES) {
        const oldest = store.keys().next().value;
        store.delete(oldest);
        stats.evictions += 1;
      }
    }
    store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    stats.sets += 1;
    return true;
  },

  async del(key) {
    return store.delete(key);
  },

  async delPrefix(prefix) {
    let removed = 0;
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
        removed += 1;
      }
    }
    return removed;
  },

  /** Cache-aside helper: `await cache.wrap(key, ttl, loader)`. */
  async wrap(key, ttlSeconds, loader) {
    const cached = await this.get(key);
    if (cached !== null) return cached;
    const value = await loader();
    if (value !== null && value !== undefined) await this.set(key, value, ttlSeconds);
    return value;
  },

  stats() {
    return { ...stats, size: store.size, driver: this.driver, ttlDefault: env.cacheTtlSeconds };
  },

  clear() {
    store.clear();
  },
};
