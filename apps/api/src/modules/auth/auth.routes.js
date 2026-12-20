/** Auth routes. Sensitive endpoints get the stricter rate limiter. */
import { Router } from 'express';
import { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from '../../../../../packages/shared/validation.js';
import { validateBody } from '../../middleware/validate.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import * as controller from './auth.controller.js';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), controller.register);
router.post('/login', authLimiter, validateBody(loginSchema), controller.login);
router.post('/logout', controller.logout);
router.get('/me', controller.me);
router.get('/csrf', controller.csrf);
router.post('/forgot-password', authLimiter, validateBody(forgotPasswordSchema), controller.forgotPassword);
router.post('/reset-password', authLimiter, validateBody(resetPasswordSchema), controller.resetPassword);

export const authRoutes = router;
