import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import type { UpdateUserBody, UploadedDocuments, UserListQuery } from "./user.types";
import * as service from "./user.service";
import { validateUpdateUser } from "./user.validation";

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
    validateUpdateUser(req.body ?? {});
    const data = await service.updateUser(getAuthUser(req).id, req.body ?? {});
    successResponse(res, data, "Profile updated");
  } catch (error) {
    next(error);
  }
};

export const getUserById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getUserById(req.params.id);
    successResponse(res, data, "User fetched");
  } catch (error) {
    next(error);
  }
};

export const updateUser: ApiHandler<IdParams, UpdateUserBody> = async (req, res, next) => {
  try {
    validateUpdateUser(req.body ?? {});
    const data = await service.updateUser(req.params.id, req.body ?? {});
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
    const data = await service.bulkDeleteUsers(req.body);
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
