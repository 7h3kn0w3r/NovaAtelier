/**
 * Server-side API client for React Server Components.
 * Talks to the Express API directly (same host), forwarding the browser's
 * cookies so authenticated views render correctly on the server.
 */
import { headers } from 'next/headers';
import { API_BASE, type ApiEnvelope } from './site';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type FetchOptions = {
  /** Forward the incoming request's cookies (default true). */
  cookie?: boolean;
  /** Next.js fetch cache revalidation window in seconds (default 60). */
  revalidate?: number;
  /** Fetch cache tags for on-demand invalidation. */
  tags?: string[];
  /** Skip caching entirely (dynamic data: cart, account…). */
  noStore?: boolean;
};

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<ApiEnvelope<T>> {
  const { cookie = true, revalidate = 60, tags, noStore = false } = options;
  const cookieHeader = cookie ? (await headers()).get('cookie') : undefined;

  const res = await fetch(`${API_BASE}${path}`, {
    ...(noStore
      ? { cache: 'no-store' as RequestCache }
      : { next: { revalidate, tags } }),
    headers: {
      'X-NA-Client': 'web',
      'Content-Type': 'application/json',
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
  });

  let body: ApiEnvelope<T>;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(res.status, 'BAD_JSON', `API returned non-JSON response (${res.status})`);
  }
  if (!res.ok || body.success === false) {
    throw new ApiError(res.status, body.error?.code ?? 'ERROR', body.error?.message ?? `API error ${res.status}`);
  }
  return body;
}

/** Convenience: returns data directly, or a fallback when the API errors. */
export async function apiData<T>(path: string, fallback: T, options: FetchOptions = {}): Promise<T> {
  try {
    const body = await apiFetch<T>(path, options);
    return body.data;
  } catch {
    return fallback;
  }
}

export async function apiMeta<T = unknown>(path: string, options: FetchOptions = {}): Promise<ApiEnvelope<T> | null> {
  try {
    return await apiFetch<T>(path, options);
  } catch {
    return null;
  }
}
