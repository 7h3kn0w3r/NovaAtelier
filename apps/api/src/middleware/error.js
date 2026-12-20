/**
 * Central error handling. Never leaks stack traces, Prisma internals,
 * or validation dumps to clients. Full details go to the server log.
 */
import { ZodError } from 'zod';
import { ApiError } from '../utils/http.js';
import { logger } from '../utils/logger.js';
import { firstZodError } from '../../../../packages/shared/validation.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `No route matches ${req.method} ${req.path}` },
  });
}

 
export function errorHandler(err, req, res, _next) {
  let payload;

  if (err instanceof ApiError) {
    payload = { status: err.status, code: err.code, message: err.message, details: err.details };
  } else if (err instanceof ZodError) {
    payload = { status: 400, code: 'VALIDATION_ERROR', message: firstZodError(err) };
  } else if (err?.code === 'P2002') {
    const target = Array.isArray(err?.meta?.target) ? err.meta.target.join(', ') : 'field';
    payload = { status: 409, code: 'CONFLICT', message: `Duplicate value for: ${target}` };
  } else if (err?.code === 'P2025') {
    payload = { status: 404, code: 'NOT_FOUND', message: 'Record not found' };
  } else {
    logger.error('Unhandled error', {
      path: req.originalUrl,
      method: req.method,
      message: err?.message,
      stack: err?.stack,
    });
    payload = { status: 500, code: 'INTERNAL', message: 'Something went wrong on our side' };
  }

  if (payload.status >= 500) {
    logger.error('Request failed', { path: req.originalUrl, status: payload.status, code: payload.code });
  } else {
    logger.warn('Request rejected', { path: req.originalUrl, status: payload.status, code: payload.code });
  }

  res.status(payload.status).json({
    success: false,
    error: { code: payload.code, message: payload.message, details: payload.details },
  });
}
