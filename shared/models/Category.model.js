import mongoose from "mongoose";
import { sanitizeImagePath } from "../utils/imageSanitizer.js";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },

    customId: {
      type: String,
      trim: true,
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },

    image: {
      type: String,
      default: "",
      set: sanitizeImagePath,
    },

    description: {
      type: String,
      default: "",
    },

    count: {
      type: Number,
      default: 0,
    },

    number: {
      type: String,
      default: "",
    },

    accentColor: {
      type: String,
      default: "",
    },

    bgColor: {
      type: String,
      default: "",
    },

    iconName: {
      type: String,
      default: "",
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true, versionKey: false }
);

categorySchema.pre("validate", function () {
  if (this.name && !this.slug) {
    this.slug = this.name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
});

export default mongoose.model("Category", categorySchema);
