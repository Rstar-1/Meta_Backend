import { Schema, model, type InferSchemaType } from "mongoose";
import { applySequentialId } from "../utils/helpers";

export const PROJECT_TYPES = ["hostinger", "github", "socialmedia", "pending"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

const specificationSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    token: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: true }
);

const projectSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    type: {
      type: String,
      enum: PROJECT_TYPES,
      default: "pending",
      lowercase: true,
      trim: true,
    },
    specifications: {
      type: [specificationSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: "__v",
  }
);

applySequentialId(projectSchema, "PRJ", "projects");

export const Project = model("Project", projectSchema);
export type IProject = InferSchemaType<typeof projectSchema>;
export type ProjectDocument = ReturnType<(typeof Project)["hydrate"]>;
