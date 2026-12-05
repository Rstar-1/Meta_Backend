import { AppError, str } from "../../../../../shared/utils";
import type { RoleBody } from "./role.types";

/** Validates role creation payload. */
export const validateCreateRole = (data: Partial<RoleBody>): void => {
  const name = str(data.rolename || data.roleName || data.name || data.role);
  if (!name) {
    throw AppError.badRequest("Role name is required");
  }
};

/** Validates role update payload. */
export const validateUpdateRole = (data: Partial<RoleBody>): void => {
  if (data.count !== undefined && Number.isNaN(Number(data.count))) {
    throw AppError.badRequest("Role count must be a valid number");
  }
};
