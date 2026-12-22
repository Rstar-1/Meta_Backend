import { SEO_TYPES, type SeoType } from "../../../../../shared/models";
import { AppError, str } from "../../../../../shared/utils";
import type { SeoBody } from "./seo.types";

export const validateSeoType = (value: unknown): SeoType => {
  const raw = str(value).toLowerCase();
  const type = raw === "blog" || raw === "news" ? "article" : raw;
  if (!(SEO_TYPES as readonly string[]).includes(type)) {
    throw AppError.badRequest(`type must be one of: ${SEO_TYPES.join(", ")}`);
  }
  return type as SeoType;
};

export const validateCreateSeo = (data: SeoBody): void => {
  if (!str(data.name)) {
    throw AppError.badRequest("Page name is required");
  }
  if (!str(data.path)) {
    throw AppError.badRequest("URL path is required");
  }
  if (data.type !== undefined) {
    validateSeoType(data.type);
  }
};

export const validateUpdateSeo = (data: SeoBody): void => {
  if (data.name !== undefined && !str(data.name)) {
    throw AppError.badRequest("Page name cannot be empty");
  }
  if (data.path !== undefined && !str(data.path)) {
    throw AppError.badRequest("URL path cannot be empty");
  }
  if (data.type !== undefined) {
    validateSeoType(data.type);
  }
};
