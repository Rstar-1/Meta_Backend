import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { AppError, getAuthUser, successResponse } from "../../../../../shared/utils";
import * as service from "./cms.service";

export const getCmsPages: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getCmsPages(req.query as Record<string, unknown>);
    successResponse(res, data, "CMS pages fetched");
  } catch (error) {
    next(error);
  }
};

export const getCmsPageById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getCmsPageById(req.params.id);
    successResponse(res, data, "CMS page fetched");
  } catch (error) {
    next(error);
  }
};

export const getCmsBySlug: ApiHandler = async (req, res, next) => {
  try {
    const slug = String((req.query as { slug?: unknown }).slug || "/");
    const data = await service.getCmsContentBySlug(slug, req.query as Record<string, unknown>);
    successResponse(res, data, "CMS content fetched");
  } catch (error) {
    next(error);
  }
};

export const createCmsPage: ApiHandler = async (req, res, next) => {
  try {
    const authUser = getAuthUser(req);
    const data = await service.createCmsPage(
      (req.body || {}) as Record<string, unknown>,
      authUser.id,
      authUser.role
    );
    successResponse(res, data, "CMS page created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const updateCmsPage: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const authUser = getAuthUser(req);
    const data = await service.updateCmsPage(
      req.params.id,
      (req.body || {}) as Record<string, unknown>,
      authUser.id,
      authUser.role
    );
    successResponse(res, data, "CMS page updated");
  } catch (error) {
    next(error);
  }
};

export const deleteCmsPage: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const perm =
      req.query.permanent === "true" ||
      (req.body as { permanent?: unknown } | undefined)?.permanent === true;
    const data = await service.deleteCmsPage(req.params.id, perm);
    successResponse(res, data, "CMS page deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteCmsPages: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteCmsPages(req.body);
    successResponse(res, data, "CMS pages deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const uploadCmsImage: ApiHandler = async (req, res, next) => {
  try {
    const url = fileUrl(req.file);
    if (!url) throw AppError.badRequest("Please select a valid image file to upload");
    successResponse(res, { url }, "Image uploaded successfully", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};
