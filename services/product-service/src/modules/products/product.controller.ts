import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ReviewInput } from "../../../../../shared/models";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { createCsvBulkUploadHandler, createStreamingCsvHandler, getAuthUser, successResponse } from "../../../../../shared/utils";
import type { ProductBody, ProductFiles, ProductListQuery, ReviewParams } from "./product.types";
import * as service from "./product.service";
import { validateCreateProduct, validateUpdateProduct } from "./product.validation";

const withFiles = (body: ProductBody | undefined, files: ProductFiles | undefined): ProductBody => {
  const result: ProductBody = { ...(body ?? {}) };
  const image = fileUrl(files?.image?.[0]);
  if (image) result.image = image;
  const images = (files?.images ?? []).map(fileUrl).filter((u): u is string => !!u);
  if (images.length) result.images = images;
  return result;
};

export const createProduct: ApiHandler<EmptyParams, ProductBody> = async (req, res, next) => {
  try {
    const body = withFiles(req.body, req.files as ProductFiles | undefined);
    validateCreateProduct(body);
    const data = await service.createProduct(body, getAuthUser(req).id);
    successResponse(res, data, "Product created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getProducts: ApiHandler<EmptyParams, never, ProductListQuery> = async (req, res, next) => {
  try {
    const data = await service.getProducts(req.query);
    successResponse(res, data, "Products fetched");
  } catch (error) {
    next(error);
  }
};

export const getProductById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getProductById(req.params.id);
    successResponse(res, data, "Product fetched");
  } catch (error) {
    next(error);
  }
};

export const updateProduct: ApiHandler<IdParams, ProductBody> = async (req, res, next) => {
  try {
    const body = withFiles(req.body, req.files as ProductFiles | undefined);
    validateUpdateProduct(body);
    const data = await service.updateProduct(req.params.id, body);
    successResponse(res, data, "Product updated");
  } catch (error) {
    next(error);
  }
};

export const deleteProduct: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteProduct(req.params.id);
    successResponse(res, data, "Product deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteProducts: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteProducts(req.body);
    successResponse(res, data, "Products deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const addReview: ApiHandler<IdParams, ReviewInput> = async (req, res, next) => {
  try {
    const data = await service.addReview(req.params.id, req.body ?? {}, getAuthUser(req).id);
    successResponse(res, data, "Review added successfully", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const deleteReview: ApiHandler<ReviewParams> = async (req, res, next) => {
  try {
    const data = await service.deleteReview(req.params.id, req.params.reviewId);
    successResponse(res, data, "Review deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const exportProductsCsv = createStreamingCsvHandler<ProductListQuery>("products.csv", service.prepareProductsCsvExport);
export const bulkUploadProductsCsv = createCsvBulkUploadHandler("Product", service.bulkUploadProductsCsv);
