import type { ListQuery } from "../../../../../shared/utils";

export interface RoleBody {
  id?: string;
  rolename?: string;
  roleName?: string;
  name?: string;
  role?: string;
  permissions?: string[] | string;
  pages?: string[] | string;
  count?: number | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
}

export type RoleListQuery = ListQuery;
