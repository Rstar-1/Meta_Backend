import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { createCsvBulkUploadHandler, createStreamingCsvHandler, getAuthUser, successResponse } from "../../../../../shared/utils";
import type { BlogCategoryBody, BlogCategoryListQuery } from "./blogCategory.types";
import * as service from "./blogCategory.service";
import { validateCreateBlogCategory, validateUpdateBlogCategory } from "./blogCategory.validation";

export const createBlogCategory: ApiHandler<EmptyParams, BlogCategoryBody> = async (req, res, next) => {
  try {
    const body = req.body ?? {};
    validateCreateBlogCategory(body);
    const data = await service.createBlogCategory(body, getAuthUser(req).id);
    successResponse(res, data, "Blog Category created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getBlogCategories: ApiHandler<EmptyParams, never, BlogCategoryListQuery> = async (req, res, next) => {
  try {
    const data = await service.getBlogCategories(req.query);
    successResponse(res, data, "Blog Categories fetched");
  } catch (error) {
    next(error);
  }
};

export const getBlogCategoryById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getBlogCategoryById(req.params.id);
    successResponse(res, data, "Blog Category fetched");
  } catch (error) {
    next(error);
  }
};

export const updateBlogCategory: ApiHandler<IdParams, BlogCategoryBody> = async (req, res, next) => {
  try {
    const body = req.body ?? {};
    validateUpdateBlogCategory(body);
    const data = await service.updateBlogCategory(req.params.id, body);
    successResponse(res, data, "Blog Category updated");
  } catch (error) {
    next(error);
  }
};

export const deleteBlogCategory: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteBlogCategory(req.params.id);
    successResponse(res, data, "Blog Category deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteBlogCategories: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteBlogCategories(req.body);
    successResponse(res, data, "Blog Categories deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const exportBlogCategoriesCsv = createStreamingCsvHandler<BlogCategoryListQuery>("blog-categories.csv", service.prepareBlogCategoriesCsvExport);
export const bulkUploadBlogCategoriesCsv = createCsvBulkUploadHandler("Blog Category", service.bulkUploadBlogCategoriesCsv);
