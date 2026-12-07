import type { ParamsDictionary } from "express-serve-static-core";
import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { logger, str, successResponse, toBool } from "../../../../../shared/utils";
import type { DeleteQuery, ProjectBody, ProjectListQuery } from "./project.types";
import * as service from "./project.service";
import { validateCreateProject, validateUpdateProject } from "./project.validation";

export const createProject: ApiHandler<EmptyParams, ProjectBody> = async (req, res, next) => {
  try {
    validateCreateProject(req.body ?? {});
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const creator = raw.createdBy || raw.userId || req.user?.id;
    const data = await service.createProject(req.body ?? {}, creator);
    successResponse(res, data, "Project created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getProjects: ApiHandler<EmptyParams, never, ProjectListQuery> = async (req, res, next) => {
  try {
    const data = await service.getProjects(req.query);
    successResponse(res, data, "Projects fetched");
  } catch (error) {
    next(error);
  }
};

export const getProjectById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getProjectById(req.params.id);
    successResponse(res, data, "Project fetched");
  } catch (error) {
    next(error);
  }
};

export const updateProject: ApiHandler<IdParams, ProjectBody> = async (req, res, next) => {
  try {
    validateUpdateProject(req.body ?? {});
    const data = await service.updateProject(req.params.id, req.body ?? {});
    successResponse(res, data, "Project updated");
  } catch (error) {
    next(error);
  }
};

export const deleteProject: ApiHandler<IdParams, never, DeleteQuery> = async (req, res, next) => {
  try {
    const data = await service.deleteProject(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, "Project deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteProjects: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const payload =
      Array.isArray(req.body) || typeof req.body === "string"
        ? req.body
        : {
            ...(req.query ?? {}),
            ...(req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {}),
          };
    const data = await service.bulkDeleteProjects(payload);
    successResponse(res, data, "Projects deleted successfully");
  } catch (error) {
    logger.warn(
      `BULK_DELETE_PROJECTS_FAILED: body=${JSON.stringify(req.body)} query=${JSON.stringify(req.query)} contentType=${req.headers["content-type"] ?? "none"}`
    );
    next(error);
  }
};

interface CredentialParams extends ParamsDictionary {
  type: string;
}

export const getProjectCredentials: ApiHandler<CredentialParams> = async (req, res, next) => {
  try {
    const projectId = str((req.query as { projectId?: unknown } | undefined)?.projectId) || undefined;
    const data = await service.getProjectCredentialsByType(req.params.type, projectId);
    successResponse(res, data, "Project credentials fetched");
  } catch (error) {
    next(error);
  }
};
