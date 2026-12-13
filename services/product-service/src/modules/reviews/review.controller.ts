import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse, toBool } from "../../../../../shared/utils";
import type { ReviewBody, ReviewDeleteQuery, ReviewListQuery } from "./review.types";
import * as service from "./review.service";

export const createReview: ApiHandler<EmptyParams, ReviewBody> = async (req, res, next) => {
  try {
    const data = await service.createReview(req.body ?? {}, getAuthUser(req).id);
    successResponse(res, data, "Review added successfully", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getReviews: ApiHandler<EmptyParams, unknown, ReviewListQuery> = async (req, res, next) => {
  try {
    const data = await service.getReviews(req.query);
    successResponse(res, data, "Reviews fetched successfully");
  } catch (error) {
    next(error);
  }
};

export const getReviewById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getReviewById(req.params.id);
    successResponse(res, data, "Review fetched successfully");
  } catch (error) {
    next(error);
  }
};

export const updateReview: ApiHandler<IdParams, ReviewBody> = async (req, res, next) => {
  try {
    const data = await service.updateReview(req.params.id, req.body ?? {});
    successResponse(res, data, "Review updated successfully");
  } catch (error) {
    next(error);
  }
};

export const deleteReview: ApiHandler<IdParams, unknown, ReviewDeleteQuery> = async (req, res, next) => {
  try {
    const data = await service.deleteReview(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, data.message);
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteReviews: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteReviews(req.body);
    successResponse(res, data, "Reviews deleted successfully");
  } catch (error) {
    next(error);
  }
};
