import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { HTTP_STATUS } from "../../../../../shared/constants";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import * as service from "./schedule.service";

export const getSchedules: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getSchedules(req.query as Record<string, unknown>);
    successResponse(res, data, "Schedules fetched");
  } catch (error) {
    next(error);
  }
};

export const getScheduleById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getScheduleById(req.params.id);
    successResponse(res, data, "Schedule fetched");
  } catch (error) {
    next(error);
  }
};

export const createSchedule: ApiHandler = async (req, res, next) => {
  try {
    const authUser = getAuthUser(req);
    const data = await service.createSchedule((req.body ?? {}) as Record<string, unknown>, authUser);
    successResponse(res, data, "Schedule created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const updateSchedule: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.updateSchedule(req.params.id, (req.body ?? {}) as Record<string, unknown>);
    successResponse(res, data, "Schedule updated");
  } catch (error) {
    next(error);
  }
};

export const publishScheduleNow: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.publishScheduleById(req.params.id);
    successResponse(res, data, "Schedule published");
  } catch (error) {
    next(error);
  }
};

export const deleteSchedule: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const permanent = req.query.permanent === "true" || (req.body as { permanent?: unknown } | undefined)?.permanent === true;
    const data = await service.deleteSchedule(req.params.id, permanent);
    successResponse(res, data, "Schedule deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteSchedules: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const data = await service.bulkDeleteSchedules(req.body);
    successResponse(res, data, "Schedules deleted successfully");
  } catch (error) {
    next(error);
  }
};
