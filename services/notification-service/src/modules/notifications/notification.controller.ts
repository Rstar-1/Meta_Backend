import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import * as service from "./notification.service";

export const getNotifications: ApiHandler<EmptyParams, never, { page?: string; limit?: string; unreadOnly?: string }> = async (req, res, next) => {
  try {
    const data = await service.getNotifications(getAuthUser(req), req.query);
    successResponse(res, data, "Notifications fetched");
  } catch (error) {
    next(error);
  }
};

export const markAsRead: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.markAsRead(req.params.id, getAuthUser(req));
    successResponse(res, data, "Notification marked as read");
  } catch (error) {
    next(error);
  }
};

export const markAllAsRead: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.markAllAsRead(getAuthUser(req));
    successResponse(res, data, "All notifications marked as read");
  } catch (error) {
    next(error);
  }
};

export const clearAll: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.clearAll(getAuthUser(req));
    successResponse(res, data, "All notifications cleared");
  } catch (error) {
    next(error);
  }
};

export const respondToAction: ApiHandler<IdParams, { action?: string }> = async (req, res, next) => {
  try {
    const data = await service.respondToAction(
      req.params.id,
      req.body?.action,
      getAuthUser(req),
      req.headers.authorization
    );
    successResponse(res, data, `Notification ${data.actionStatus}`);
  } catch (error) {
    next(error);
  }
};

export const deleteNotification: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteNotification(req.params.id);
    successResponse(res, data, "Notification deleted");
  } catch (error) {
    next(error);
  }
};
