'use client';

/**
 * Browser-side API client.
 * Uses relative URLs through the platform gateway (?XTransformPort=3001 →
 * Express). Attaches the CSRF token and the first-party client header on
 * every call. Never throws raw — returns typed errors for UI handling.
 */
import { API_GATEWAY_PORT, type ApiEnvelope } from './site';

const BASE = `/api`;

export class ApiClientError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)na_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function withGateway(path: string): string {
  const separator = path.includes('?') ? '&' : '?';
  return `${BASE}${path}${separator}XTransformPort=${API_GATEWAY_PORT}`;
}

async function request<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<ApiEnvelope<T>> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('X-NA-Client', 'web');
  headers.set('Accept', 'application/json');
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  const csrf = readCsrfCookie();
  if (csrf) headers.set('X-CSRF-Token', csrf);

  const res = await fetch(withGateway(path), {
    ...rest,
    headers,
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    credentials: 'same-origin',
  });

  let body: ApiEnvelope<T>;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiClientError(res.status, 'BAD_JSON', 'Unexpected API response');
  }
  if (!res.ok || body.success === false) {
    throw new ApiClientError(res.status, body.error?.code ?? 'ERROR', body.error?.message ?? 'Request failed');
  }
  return body;
}

/** Bootstraps the CSRF + guest identity cookies (call once on app mount). */
export async function bootstrapSession(): Promise<void> {
  try {
    await request<{ csrfToken: string }>('/auth/csrf');
  } catch {
    /* non-fatal — CSRF header fallback still applies */
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, json?: unknown) => request<T>(path, { method: 'POST', json }),
  patch: <T>(path: string, json?: unknown) => request<T>(path, { method: 'PATCH', json }),
  put: <T>(path: string, json?: unknown) => request<T>(path, { method: 'PUT', json }),
  delete: <T>(path: string, json?: unknown) => request<T>(path, { method: 'DELETE', json }),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
