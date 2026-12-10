import type { ListQuery } from "../../../../../shared/utils";

export interface LocationBody {
  id?: string;
  title?: string;
  city?: string;
  address?: string;
  pinLabel?: string;
  lat?: number | string;
  lng?: number | string;
  rating?: number | string;
  mapType?: "landmark" | "pill" | string;
  image?: string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
  createdBy?: string | unknown;
  vendorBy?: string | unknown;
  VendorBy?: string | unknown;
  hrBy?: string | unknown;
  HrBy?: string | unknown;
}

export interface LocationListQuery extends ListQuery {
  city?: string;
}

export interface LocationDeleteQuery {
  permanent?: string;
}
