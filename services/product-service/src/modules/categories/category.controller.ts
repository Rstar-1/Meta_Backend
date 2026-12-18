import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { createCsvBulkUploadHandler, createStreamingCsvHandler, getAuthUser, successResponse } from "../../../../../shared/utils";
import type { CategoryBody, CategoryListQuery } from "./category.types";
import * as service from "./category.service";
import { validateCreateCategory, validateUpdateCategory } from "./category.validation";

const withImage = (body: CategoryBody | undefined, file: Express.Multer.File | undefined): CategoryBody => {
  const image = fileUrl(file);
  return { ...(body ?? {}), ...(image ? { image } : {}) };
};

export const createCategory: ApiHandler<EmptyParams, CategoryBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateCreateCategory(body);
    const data = await service.createCategory(body, getAuthUser(req).id);
    successResponse(res, data, "Category created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getCategories: ApiHandler<EmptyParams, never, CategoryListQuery> = async (req, res, next) => {
  try {
    const data = await service.getCategories(req.query);
    successResponse(res, data, "Categories fetched");
  } catch (error) {
    next(error);
  }
};

export const getCategoryById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getCategoryById(req.params.id);
    successResponse(res, data, "Category fetched");
  } catch (error) {
    next(error);
  }
};

export const updateCategory: ApiHandler<IdParams, CategoryBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateUpdateCategory(body);
    const data = await service.updateCategory(req.params.id, body);
    successResponse(res, data, "Category updated");
  } catch (error) {
    next(error);
  }
};

export const deleteCategory: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteCategory(req.params.id);
    successResponse(res, data, "Category deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteCategories: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteCategories(req.body);
    successResponse(res, data, "Categories deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const exportCategoriesCsv = createStreamingCsvHandler<CategoryListQuery>("product-categories.csv", service.prepareCategoriesCsvExport);
export const bulkUploadCategoriesCsv = createCsvBulkUploadHandler("Product Category", service.bulkUploadCategoriesCsv);
