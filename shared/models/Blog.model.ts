import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applyListIndexes, applySequentialId, withVirtuals } from "../utils/helpers";
import { reviewSchema, specificationSchema } from "./Review.schema";

const blogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // BLOG-001
    categoryId: { type: Schema.Types.ObjectId, ref: "BlogCategory", required: true },
    blogName: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    shortDesc: { type: String, default: "", trim: true },
    quote: { type: String, default: "", trim: true },
    image: { type: String, default: "" },
    readTime: { type: String, default: "1 min read" },
    badges: { type: [String], default: [] },
    specifications: { type: [specificationSchema], default: [] },
    reviews: { type: [reviewSchema], default: [] },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(blogSchema, "name", "blogName");
aliasVirtual(blogSchema, "VendorBy", "vendorBy");
aliasVirtual(blogSchema, "title", "blogName");
applySequentialId(blogSchema, "BLOG", "blogs");
applyListIndexes(blogSchema);
blogSchema.index({ categoryId: 1, isDeleted: 1 });

export const Blog = model("Blog", blogSchema, "blogs");
export type IBlog = InferSchemaType<typeof blogSchema>;
