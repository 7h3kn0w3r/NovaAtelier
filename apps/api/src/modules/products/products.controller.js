/** Product catalog controllers. */
import { ok, parsePagination } from '../../utils/http.js';
import * as service from './products.service.js';

export async function list(req, res) {
  const { page, pageSize } = parsePagination(req.query, { defaultPageSize: 12, maxPageSize: 48 });
  const result = await service.listProducts({ ...req.query, page, pageSize });
  return ok(res, result.items, {
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
    appliedFilters: result.appliedFilters,
    category: result.resolvedCategory
      ? { name: result.resolvedCategory.name, slug: result.resolvedCategory.slug, genderTarget: result.resolvedCategory.genderTarget, description: result.resolvedCategory.description }
      : null,
  });
}

export async function detail(req, res) {
  const product = await service.getProductDetail(req.params.slug);
  return ok(res, product);
}

export async function reviews(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
  const pageSize = Math.min(24, Math.max(1, Number.parseInt(req.query.pageSize ?? '8', 10) || 8));
  const result = await service.getProductReviews(req.params.slug, { page, pageSize });
  return ok(res, result.items, { total: result.total, page: result.page, pageSize: result.pageSize, totalPages: result.totalPages });
}

export async function filters(req, res) {
  const options = await service.getFilterOptions(req.query);
  return ok(res, options);
}

export async function featured(req, res) {
  const take = Math.min(12, Number.parseInt(req.query.take ?? '8', 10) || 8);
  const gender = req.query.gender;
  const items = await service.listFeatured(take, gender);
  return ok(res, items);
}
