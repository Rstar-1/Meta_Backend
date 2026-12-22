import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applyListIndexes, applySequentialId, withVirtuals } from "../utils/helpers";

export const CMS_FIELD_TYPES = ["text", "image", "video", "array"] as const;
export const CMS_ARRAY_ITEM_TYPES = ["text", "image", "video"] as const;

const cmsArrayPairSchema = new Schema(
  {
    text: { type: String, default: "", trim: true },
    img: { type: String, default: "", trim: true },
    video: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const cmsArrayItemSchema = new Schema(
  {
    text: { type: String, default: "", trim: true },
    img: { type: String, default: "", trim: true },
    video: { type: String, default: "", trim: true },
    fields: { type: [cmsArrayPairSchema], default: undefined },
  },
  { _id: false }
);

const cmsFieldSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, trim: true },
    type: { type: String, enum: CMS_FIELD_TYPES, required: true },
    value: { type: String, default: "" },
    items: { type: [cmsArrayItemSchema], default: [] },
  },
  { _id: false }
);

const cmsPageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // CMS-001
    pageName: { type: String, required: true, trim: true },
    slug: { type: String, default: "", trim: true },
    fields: { type: [cmsFieldSchema], default: [] },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(cmsPageSchema, "name", "pageName");
aliasVirtual(cmsPageSchema, "VendorBy", "vendorBy");
applySequentialId(cmsPageSchema, "CMS", "cmspages");
applyListIndexes(cmsPageSchema);

export const CmsPage = model("CmsPage", cmsPageSchema, "cmspages");
export type ICmsPage = InferSchemaType<typeof cmsPageSchema>;
export interface CmsArrayPairDto {
  text: string;
  img: string;
  video?: string;
}
export interface CmsArrayItemDto {
  text: string;
  img: string;
  video?: string;
  fields?: CmsArrayPairDto[];
}
export interface CmsFieldDto {
  id: string;
  name: string;
  key: string;
  type: "text" | "image" | "video" | "array";
  value: string;
  items: CmsArrayItemDto[];
}
