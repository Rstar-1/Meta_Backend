import { Schema, model, type InferSchemaType } from "mongoose";
import { applySequentialId } from "../utils/helpers";
import { SOCIAL_PLATFORMS } from "./SocialPost.model";

const connectionStatsSchema = new Schema(
  {
    followers: { type: Number, default: 0 },
    following: { type: Number, default: 0 },
    mediaCount: { type: Number, default: 0 },
    subscribers: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
    posts: { type: Number, default: 0 },
  },
  { _id: false }
);

const socialConnectionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // SCON-001
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS,
      required: true,
      lowercase: true,
      trim: true,
    },
    projectId: { type: String, default: "", trim: true },
    clientProfile: { type: String, default: "Workspace Default", trim: true },
    externalAccountId: { type: String, required: true, trim: true },
    handle: { type: String, default: "", trim: true },
    username: { type: String, default: "", trim: true },
    name: { type: String, default: "", trim: true },
    displayName: { type: String, default: "", trim: true },
    avatar: { type: String, default: "", trim: true },
    bio: { type: String, default: "", trim: true },
    accessToken: { type: String, default: "", select: false },
    refreshToken: { type: String, default: "", select: false },
    expiresAt: { type: Date, default: null },
    status: { type: String, default: "connected", trim: true },
    modeLabel: { type: String, default: "Live OAuth", trim: true },
    stats: { type: connectionStatsSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: "__v" }
);

applySequentialId(socialConnectionSchema, "SCON", "socialconnections");

export const SocialConnection = model("SocialConnection", socialConnectionSchema, "socialconnections");
export type ISocialConnection = InferSchemaType<typeof socialConnectionSchema>;
export type SocialConnectionDocument = ReturnType<(typeof SocialConnection)["hydrate"]>;
