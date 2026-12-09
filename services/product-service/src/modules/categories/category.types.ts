import type { ListQuery } from "../../../../../shared/utils";

export interface CategoryBody {
  id?: string;
  categoryName?: string;
  name?: string;
  slug?: string;
  description?: string;
  image?: string;
  iconName?: string;
  count?: number | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
  vendorBy?: string | unknown;
  VendorBy?: string | unknown;
}

export type CategoryListQuery = ListQuery;
