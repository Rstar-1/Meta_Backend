import { HTTP_STATUS } from "../../../../../shared/constants";
import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import type { CreateUserBody, UpdateUserBody, UploadedDocuments, UserListQuery } from "./user.types";
import * as service from "./user.service";
import { validateCreateUser, validateUpdateUser } from "./user.validation";

const applyUploadedMedia = <T extends { image?: string; alternatelogo?: string; documents?: unknown }>(
  req: { files?: unknown },
  body: T
): T => {
  const files = req.files as UploadedDocuments | undefined;
  const image = fileUrl(files?.image?.[0]);
  if (image) body.image = image;

  const alternatelogo = fileUrl(files?.alternatelogo?.[0]);
  if (alternatelogo) body.alternatelogo = alternatelogo;

  const documents = {
    gstCertificate: fileUrl(files?.gstCertificate?.[0]),
    panCard: fileUrl(files?.panCard?.[0]),
    shopPhoto: fileUrl(files?.shopPhoto?.[0]),
  };
  if (Object.values(documents).some(Boolean)) body.documents = documents;
  return body;
};

export const createUser: ApiHandler<EmptyParams, CreateUserBody> = async (req, res, next) => {
  try {
    const body = applyUploadedMedia(req, { ...(req.body ?? {}) } as CreateUserBody);

    validateCreateUser(body);
    const data = await service.createUser(body);
    successResponse(res, data, "User created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getUsers: ApiHandler<EmptyParams, never, UserListQuery> = async (req, res, next) => {
  try {
    const data = await service.getUsers(req.query, req.user);
    successResponse(res, data, "Users fetched");
  } catch (error) {
    next(error);
  }
};

export const getProfile: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getUserById(getAuthUser(req).id);
    successResponse(res, data, "Profile fetched");
  } catch (error) {
    next(error);
  }
};

export const updateProfile: ApiHandler<EmptyParams, UpdateUserBody> = async (req, res, next) => {
  try {
    const body = applyUploadedMedia(req, { ...(req.body ?? {}) } as UpdateUserBody);
    validateUpdateUser(body);
    const data = await service.updateUser(getAuthUser(req).id, body);
    successResponse(res, data, "Profile updated");
  } catch (error) {
    next(error);
  }
};

export const getUserById: ApiHandler<IdParams, never, { website?: string }> = async (req, res, next) => {
  try {
    const isWebsitePublic = Boolean(req.query.website && !req.user);
    const data = await service.getUserById(req.params.id, isWebsitePublic);
    successResponse(res, data, "User fetched");
  } catch (error) {
    next(error);
  }
};

export const updateUser: ApiHandler<IdParams, UpdateUserBody> = async (req, res, next) => {
  try {
    const body = applyUploadedMedia(req, { ...(req.body ?? {}) } as UpdateUserBody);
    validateUpdateUser(body);
    const data = await service.updateUser(req.params.id, body);
    successResponse(res, data, "User updated");
  } catch (error) {
    next(error);
  }
};

export const deleteUser: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.deleteUser(req.params.id);
    successResponse(res, data, "User deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteUsers: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const payload =
      Array.isArray(req.body) || typeof req.body === "string"
        ? req.body
        : {
            ...(req.query ?? {}),
            ...(req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {}),
          };
    const data = await service.bulkDeleteUsers(payload);
    successResponse(res, data, "Users deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const uploadDocuments: ApiHandler = async (req, res, next) => {
  try {
    const files = req.files as UploadedDocuments | undefined;
    const documents = {
      gstCertificate: fileUrl(files?.gstCertificate?.[0]),
      panCard: fileUrl(files?.panCard?.[0]),
      shopPhoto: fileUrl(files?.shopPhoto?.[0]),
    };
    const data = await service.updateUser(getAuthUser(req).id, { documents });
    successResponse(res, data, "Documents uploaded");
  } catch (error) {
    next(error);
  }
};
