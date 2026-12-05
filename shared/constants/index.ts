export * from "./messages";
export * from "./roles";
export * from "./statusCodes";

import { messages } from "./messages";
import { PERMISSIONS, roles, SUPER_ROLES } from "./roles";
import { HTTP_STATUS } from "./statusCodes";

export const statusCodes = { HTTP_STATUS };
export const constants = {
  messages,
  roles,
  SUPER_ROLES,
  PERMISSIONS,
  HTTP_STATUS,
  statusCodes,
};
