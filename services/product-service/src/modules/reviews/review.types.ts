import type { ReviewInput } from "../../../../../shared/models";
import type { ListQuery } from "../../../../../shared/utils";

export type ReviewTargetType = "product" | "blog";

export interface ReviewDeleteQuery {
  permanent?: string;
}

export interface ReviewListQuery extends ListQuery {
  type?: ReviewTargetType | string;
  productId?: string;
  blogId?: string;
  vendorBy?: string;
  vendorId?: string;
  vendor?: string;
}

export interface ReviewBody extends ReviewInput {
  type?: ReviewTargetType | string;
  productId?: string;
  blogId?: string;
  createdBy?: string;
  vendorBy?: string;
}

export interface NormalizedReview {
  _id: string;
  id: string;
  type: ReviewTargetType;
  productId?: string;
  blogId?: string;
  targetId: string;
  targetCode: string;
  itemName: string;
  productName?: string;
  blogName?: string;
  subText: string;
  image: string;
  comment: string;
  rating: number;
  ratingDisplay: string;
  isActive: boolean;
  isDeleted: boolean;
  createdBy: unknown;
  createdby: unknown;
  vendorBy: unknown;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
