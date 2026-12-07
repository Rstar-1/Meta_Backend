export const roles = {
  ADMIN: "admin",
  DEV_ADMIN: "dev admin",
  MANAGER: "manager",
  CUSTOMER: "customer",
  VENDOR: "vendor",
  ACCOUNTANT: "accountant",
  ARCHIVED: "archived",
} as const;

/** Roles that bypass permission checks. */
export const SUPER_ROLES: readonly string[] = [
  roles.ADMIN,
  roles.DEV_ADMIN,
  roles.MANAGER,
  "dev admin",
  "dev_admin",
  "devadmin",
  "super admin",
  "super_admin",
];

/** Permission names used by route guards. */
export const PERMISSIONS = {
  USER_CREATE: "USER_CREATE",
  USER_VIEW: "USER_VIEW",
  USER_UPDATE: "USER_UPDATE",
  USER_DELETE: "USER_DELETE",
  ROLE_CREATE: "ROLE_CREATE",
  ROLE_UPDATE: "ROLE_UPDATE",
  ROLE_DELETE: "ROLE_DELETE",
  LEAD_VIEW: "LEAD_VIEW",
  LEAD_UPDATE: "LEAD_UPDATE",
  LEAD_DELETE: "LEAD_DELETE",
  PROJECT_VIEW: "PROJECT_VIEW",
  PROJECT_CREATE: "PROJECT_CREATE",
  PROJECT_UPDATE: "PROJECT_UPDATE",
  PROJECT_DELETE: "PROJECT_DELETE",
} as const;
