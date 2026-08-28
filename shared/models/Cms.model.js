import mongoose from "mongoose";
import { sanitizeImagePath } from "../utils/imageSanitizer.js";

const customFieldSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
    },
    value: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const cmsSchema = new mongoose.Schema(
  {
    customId: {
      type: String,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    category: {
      type: String,
      default: "Homepage",
      trim: true,
      index: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    image: {
      type: String,
      default: "",
      set: sanitizeImagePath,
    },
    images: [
      {
        type: String,
        set: sanitizeImagePath,
      },
    ],
    customFields: [customFieldSchema],
    status: {
      type: String,
      enum: ["Published", "Draft"],
      default: "Published",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true, versionKey: false }
);

cmsSchema.pre("validate", function () {
  if (!this.name && this.title) {
    this.name = this.title;
  }
  const cmsName = this.name || this.title;
  if (cmsName && !this.slug) {
    this.slug = cmsName
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
});

export default mongoose.model("Cms", cmsSchema);
