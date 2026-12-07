import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { AppError, getAuthUser, successResponse, toBool } from "../../../../../shared/utils";
import type {
  SeedBody,
  SeedQuery,
  SeoBody,
  SeoDeleteQuery,
  SeoListQuery,
  SeoPageParams,
  SeoPathQuery,
} from "./seo.types";
import * as service from "./seo.service";
import { validateCreateSeo, validateUpdateSeo } from "./seo.validation";

const withImage = (body: SeoBody | undefined, file: Express.Multer.File | undefined): SeoBody => {
  const image = fileUrl(file);
  return { ...(body ?? {}), ...(image ? { image } : {}) };
};

export const createSeo: ApiHandler<EmptyParams, SeoBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateCreateSeo(body);
    const data = await service.createSeo(body, getAuthUser(req).id);
    successResponse(res, data, "SEO configuration created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getSeoList: ApiHandler<EmptyParams, never, SeoListQuery> = async (req, res, next) => {
  try {
    const data = await service.getSeoList(req.query);
    successResponse(res, data, "SEO configurations fetched");
  } catch (error) {
    next(error);
  }
};

export const getSeoByPage: ApiHandler<SeoPageParams> = async (req, res, next) => {
  try {
    const data = await service.getSeoByPage(req.params.page);
    successResponse(res, data, "SEO configuration fetched");
  } catch (error) {
    next(error);
  }
};

export const getSeoByPath: ApiHandler<EmptyParams, never, SeoPathQuery> = async (req, res, next) => {
  try {
    const data = await service.getSeoByPath(req.query.path);
    successResponse(res, data, "SEO configuration fetched");
  } catch (error) {
    next(error);
  }
};

export const getSeoById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getSeoById(req.params.id);
    successResponse(res, data, "SEO configuration fetched");
  } catch (error) {
    next(error);
  }
};

export const updateSeo: ApiHandler<IdParams, SeoBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateUpdateSeo(body);
    const data = await service.updateSeo(req.params.id, body);
    successResponse(res, data, "SEO configuration updated");
  } catch (error) {
    next(error);
  }
};

export const deleteSeo: ApiHandler<IdParams, never, SeoDeleteQuery> = async (req, res, next) => {
  try {
    const data = await service.deleteSeo(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, "SEO configuration deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteSeo: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteSeo(req.body);
    successResponse(res, data, "SEO configurations deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const seedSeo: ApiHandler<EmptyParams, SeedBody, SeedQuery> = async (req, res, next) => {
  try {
    const force = toBool(req.query.force) || toBool(req.body?.force);
    const data = await service.seedInitialSeo(force, getAuthUser(req).id);
    successResponse(res, data, "SEO seed executed");
  } catch (error) {
    next(error);
  }
};

export const uploadImage: ApiHandler = async (req, res, next) => {
  try {
    const url = fileUrl(req.file);
    if (!url || !req.file) throw AppError.badRequest("No image file provided");
    successResponse(
      res,
      { url, originalName: req.file.originalname },
      "Image uploaded successfully",
      HTTP_STATUS.CREATED
    );
  } catch (error) {
    next(error);
  }
};
