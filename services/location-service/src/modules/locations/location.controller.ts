import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse, toBool } from "../../../../../shared/utils";
import type { LocationBody, LocationDeleteQuery, LocationListQuery } from "./location.types";
import * as service from "./location.service";
import { validateCreateLocation, validateUpdateLocation } from "./location.validation";

const withImage = (body: LocationBody | undefined, file: Express.Multer.File | undefined): LocationBody => {
  const image = fileUrl(file);
  return { ...(body ?? {}), ...(image ? { image } : {}) };
};

export const createLocation: ApiHandler<EmptyParams, LocationBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateCreateLocation(body);
    const data = await service.createLocation(body, getAuthUser(req).id);
    successResponse(res, data, "Location created successfully", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getLocations: ApiHandler<EmptyParams, never, LocationListQuery> = async (req, res, next) => {
  try {
    const data = await service.getLocations(req.query);
    successResponse(res, data, "Locations fetched successfully");
  } catch (error) {
    next(error);
  }
};

export const getLocationById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getLocationById(req.params.id);
    successResponse(res, data, "Location fetched successfully");
  } catch (error) {
    next(error);
  }
};

export const updateLocation: ApiHandler<IdParams, LocationBody> = async (req, res, next) => {
  try {
    const body = withImage(req.body, req.file);
    validateUpdateLocation(body);
    const data = await service.updateLocation(req.params.id, body);
    successResponse(res, data, "Location updated successfully");
  } catch (error) {
    next(error);
  }
};

export const deleteLocation: ApiHandler<IdParams, never, LocationDeleteQuery> = async (req, res, next) => {
  try {
    const data = await service.deleteLocation(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, "Location deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteLocations: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteLocations(req.body);
    successResponse(res, data, "Locations deleted successfully");
  } catch (error) {
    next(error);
  }
};
