import { AppError, str } from "../../../../../shared/utils";
import type { BlogBody } from "./blog.types";

export const validateCreateBlog = (data: BlogBody): void => {
  const blogName = str(data.blogName || data.name || data.title);
  const description = str(data.description);
  if (!blogName) {
    throw AppError.badRequest("Blog name is required");
  }
  if (!description) {
    throw AppError.badRequest("Blog description is required");
  }
  if (!str(data.categoryId)) {
    throw AppError.badRequest("Category ID is required");
  }
};

export const validateUpdateBlog = (data: BlogBody): void => {
  if (data.blogName !== undefined || data.name !== undefined || data.title !== undefined) {
    const blogName = str(data.blogName || data.name || data.title);
    if (!blogName) {
      throw AppError.badRequest("Blog name cannot be empty");
    }
  }
  if (data.description !== undefined && !str(data.description)) {
    throw AppError.badRequest("Blog description cannot be empty");
  }
};
