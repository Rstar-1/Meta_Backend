import { PRODUCT_SEVERITIES } from "../../../../../shared/models";
import { AppError, str } from "../../../../../shared/utils";
import type { ProductBody } from "./product.types";

export const validateProductSeverity = (value: unknown): (typeof PRODUCT_SEVERITIES)[number] => {
  const sev = str(value).toLowerCase();
  if (!(PRODUCT_SEVERITIES as readonly string[]).includes(sev)) {
    throw AppError.badRequest(`Severity must be one of: ${PRODUCT_SEVERITIES.join(", ")}`);
  }
  return sev as (typeof PRODUCT_SEVERITIES)[number];
};

export const validateCreateProduct = (data: ProductBody): void => {
  const productName = str(data.productName || data.name);
  if (!productName) {
    throw AppError.badRequest("Product name is required");
  }
  if (data.price === undefined || data.price === "" || !Number.isFinite(Number(data.price)) || Number(data.price) < 0) {
    throw AppError.badRequest("Valid price is required");
  }
  if (!str(data.categoryId)) {
    throw AppError.badRequest("Category ID is required");
  }
  if (data.severity !== undefined) {
    validateProductSeverity(data.severity);
  }
};

export const validateUpdateProduct = (data: ProductBody): void => {
  if (data.productName !== undefined || data.name !== undefined) {
    if (!str(data.productName || data.name)) {
      throw AppError.badRequest("Product name cannot be empty");
    }
  }
  if (data.price !== undefined && (data.price === "" || !Number.isFinite(Number(data.price)) || Number(data.price) < 0)) {
    throw AppError.badRequest("Valid price is required");
  }
  if (data.severity !== undefined) {
    validateProductSeverity(data.severity);
  }
};
