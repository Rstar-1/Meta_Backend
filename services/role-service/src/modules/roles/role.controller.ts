import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { logger, successResponse } from "../../../../../shared/utils";
import type { RoleBody, RoleListQuery } from "./role.types";
import * as service from "./role.service";
import { validateCreateRole, validateUpdateRole } from "./role.validation";

export const createRole: ApiHandler<EmptyParams, RoleBody> = async (req, res, next) => {
  try {
    validateCreateRole(req.body ?? {});
    const data = await service.createRole(req.body ?? {});
    successResponse(res, data, "Role created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getRoles: ApiHandler<EmptyParams, never, RoleListQuery> = async (req, res, next) => {
  try {
    const data = await service.getRoles(req.query);
    successResponse(res, data, "Roles fetched");
  } catch (error) {
    next(error);
  }
};

export const getRoleById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getRoleById(req.params.id);
    successResponse(res, data, "Role fetched");
  } catch (error) {
    next(error);
  }
};

export const updateRole: ApiHandler<IdParams, RoleBody> = async (req, res, next) => {
  try {
    validateUpdateRole(req.body ?? {});
    const data = await service.updateRole(req.params.id, req.body ?? {});
    successResponse(res, data, "Role updated");
  } catch (error) {
    next(error);
  }
};

export const deleteRole: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteRole(req.params.id);
    successResponse(res, data, "Role deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteRoles: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const payload =
      Array.isArray(req.body) || typeof req.body === "string"
        ? req.body
        : {
            ...(req.query ?? {}),
            ...(req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {}),
          };
    const data = await service.bulkDeleteRoles(payload);
    successResponse(res, data, "Roles deleted successfully");
  } catch (error) {
    logger.warn(
      `BULK_DELETE_ROLES_FAILED: body=${JSON.stringify(req.body)} query=${JSON.stringify(req.query)} contentType=${req.headers["content-type"] ?? "none"}`
    );
    next(error);
  }
};
