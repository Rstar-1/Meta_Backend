import type { ListQuery } from "../../../../../shared/utils";

export interface BlogCategoryBody {
  id?: string;
  categoryName?: string;
  name?: string;
  count?: number | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
}

export type BlogCategoryListQuery = ListQuery;
