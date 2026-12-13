import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applyListIndexes, applySequentialId, withVirtuals } from "../utils/helpers";

const blogCategorySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // BCAT-001
    categoryName: { type: String, required: true, trim: true },
    count: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(blogCategorySchema, "name", "categoryName");
aliasVirtual(blogCategorySchema, "VendorBy", "vendorBy");
applySequentialId(blogCategorySchema, "BCAT", "blogcategories");
applyListIndexes(blogCategorySchema);

export const BlogCategory = model("BlogCategory", blogCategorySchema, "blogcategories");
export type IBlogCategory = InferSchemaType<typeof blogCategorySchema>;
