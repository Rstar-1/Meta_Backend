import type { ReviewInput, SpecificationInput } from "../../../../../shared/models";
import type { ListQuery } from "../../../../../shared/utils";

export interface BlogBody {
  id?: string;
  /** Mongo _id, BCAT-001 or category name */
  categoryId?: string;
  blogName?: string;
  name?: string;
  title?: string;
  description?: string;
  shortDesc?: string;
  quote?: string;
  image?: string;
  readTime?: string;
  badges?: string[] | string;
  specifications?: SpecificationInput[] | string;
  reviews?: ReviewInput[] | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
  vendorBy?: string | unknown;
  VendorBy?: string | unknown;
}

export interface BlogListQuery extends ListQuery {
  categoryId?: string;
}
