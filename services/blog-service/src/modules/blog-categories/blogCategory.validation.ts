import { AppError, str, toNumber } from "../../../../../shared/utils";
import type { BlogCategoryBody } from "./blogCategory.types";

export const validateCreateBlogCategory = (data: BlogCategoryBody): void => {
  const name = str(data.categoryName || data.name);
  if (!name) {
    throw AppError.badRequest("Category name is required");
  }
  if (data.count !== undefined && toNumber(data.count) < 0) {
    throw AppError.badRequest("Category count cannot be negative");
  }
};

export const validateUpdateBlogCategory = (data: BlogCategoryBody): void => {
  if (data.categoryName !== undefined || data.name !== undefined) {
    const name = str(data.categoryName || data.name);
    if (!name) {
      throw AppError.badRequest("Category name cannot be empty");
    }
  }
  if (data.count !== undefined && !Number.isFinite(Number(data.count))) {
    throw AppError.badRequest("Count must be a valid number");
  }
};
