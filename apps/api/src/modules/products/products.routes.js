/** Product catalog routes. */
import { Router } from 'express';
import { asyncHandler, ok, parsePagination } from '../../utils/http.js';
import { validateQuery } from '../../middleware/validate.js';
import { productQuerySchema } from './products.service.js';
import * as controller from './products.controller.js';

const router = Router();

router.get('/', asyncHandler(controller.list));
router.get('/filters', asyncHandler(controller.filters));
router.get('/featured', asyncHandler(controller.featured));
router.get('/:slug/reviews', asyncHandler(controller.reviews));
router.get('/:slug', asyncHandler(controller.detail));

export const productRoutes = router;
