/** Zod-powered request validation middleware. */
import { errors } from '../utils/http.js';
import { firstZodError } from '../../../../packages/shared/validation.js';

export const validateBody = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) return next(errors.badRequest(firstZodError(result.error)));
  req.body = result.data;
  return next();
};

export const validateQuery = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.query ?? {});
  if (!result.success) return next(errors.badRequest(firstZodError(result.error)));
  req.validatedQuery = result.data;
  return next();
};
