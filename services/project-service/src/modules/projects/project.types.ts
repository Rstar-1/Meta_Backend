import type { ProjectType } from "../../../../../shared/models";
import type { ListQuery } from "../../../../../shared/utils";

export interface ProjectSpecificationInput {
  _id?: string;
  name?: string;
  key?: string;
  token?: string;
  value?: string;
}

export interface ProjectBody {
  id?: string;
  title?: string;
  description?: string;
  type?: ProjectType | string;
  specifications?: ProjectSpecificationInput[] | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
  createdBy?: string;
  userId?: string;
}

export interface ProjectListQuery extends ListQuery {
  type?: string;
}

export interface DeleteQuery {
  permanent?: string | boolean;
}
