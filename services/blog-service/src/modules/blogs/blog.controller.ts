import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ReviewInput } from "../../../../../shared/models";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { createCsvBulkUploadHandler, createStreamingCsvHandler, getAuthUser, successResponse } from "../../../../../shared/utils";
import type { BlogBody, BlogListQuery } from "./blog.types";
import * as service from "./blog.service";
import { validateCreateBlog, validateUpdateBlog } from "./blog.validation";

export interface BlogReviewParams {
  id: string;
  reviewId: string;
  [key: string]: string;
}

const withImage = (body: BlogBody | undefined, file: Express.Multer.File | undefined): BlogBody => {
  const image = fileUrl(file);
  return { ...(body ?? {}), ...(image ? { image } : {}) };
};

export const createBlog: ApiHandler<EmptyParams, BlogBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateCreateBlog(body);
    const data = await service.createBlog(body, getAuthUser(req).id);
    successResponse(res, data, "Blog created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getBlogs: ApiHandler<EmptyParams, never, BlogListQuery> = async (req, res, next) => {
  try {
    const data = await service.getBlogs(req.query);
    successResponse(res, data, "Blogs fetched");
  } catch (error) {
    next(error);
  }
};

export const getBlogById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getBlogById(req.params.id);
    successResponse(res, data, "Blog fetched");
  } catch (error) {
    next(error);
  }
};

export const updateBlog: ApiHandler<IdParams, BlogBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateUpdateBlog(body);
    const data = await service.updateBlog(req.params.id, body);
    successResponse(res, data, "Blog updated");
  } catch (error) {
    next(error);
  }
};

export const deleteBlog: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteBlog(req.params.id);
    successResponse(res, data, "Blog deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteBlogs: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteBlogs(req.body);
    successResponse(res, data, "Blogs deleted successfully");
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

export const deleteReview: ApiHandler<BlogReviewParams> = async (req, res, next) => {
  try {
    const data = await service.deleteReview(req.params.id, req.params.reviewId);
    successResponse(res, data, "Review deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const exportBlogsCsv = createStreamingCsvHandler<BlogListQuery>("blogs.csv", service.prepareBlogsCsvExport);
export const bulkUploadBlogsCsv = createCsvBulkUploadHandler("Blog", service.bulkUploadBlogsCsv);
