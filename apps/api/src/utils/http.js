/**
 * HTTP helpers: typed API errors, async route wrapper, envelope responses.
 * All error responses funnel through ApiError so the central error
 * middleware never leaks stack traces or internals.
 */
export class ApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  badRequest: (msg = 'Invalid request', details) => new ApiError(400, 'BAD_REQUEST', msg, details),
  unauthorized: (msg = 'Authentication required') => new ApiError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'You do not have access to this resource') => new ApiError(403, 'FORBIDDEN', msg),
  notFound: (msg = 'Resource not found') => new ApiError(404, 'NOT_FOUND', msg),
  conflict: (msg = 'Conflict with current state') => new ApiError(409, 'CONFLICT', msg),
  /** 402 — used by the simulated payment gateway (decline = no order created). */
  paymentDeclined: (msg = 'Payment was declined', details) => new ApiError(402, 'PAYMENT_DECLINED', msg, details),
  gone: (msg = 'Resource is no longer available') => new ApiError(410, 'GONE', msg),
  tooMany: (msg = 'Too many requests, slow down') => new ApiError(429, 'RATE_LIMITED', msg),
  internal: (msg = 'Something went wrong on our side') => new ApiError(500, 'INTERNAL', msg),
};

/** Wrap async controllers so rejections reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function ok(res, data, meta = undefined, status = 200) {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(status).json(body);
}

export function created(res, data) {
  return ok(res, data, undefined, 201);
}

/** Parse & sanity-check `page` / `pageSize` / `sort` query params. */
export function parsePagination(query, { maxPageSize = 48, defaultPageSize = 12 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const pageSizeRaw = Number.parseInt(query.pageSize ?? String(defaultPageSize), 10) || defaultPageSize;
  const pageSize = Math.min(Math.max(1, pageSizeRaw), maxPageSize);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
