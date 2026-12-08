import { Schema, model, type InferSchemaType } from "mongoose";
import { applySequentialId } from "../utils/helpers";

export const SOCIAL_PLATFORMS = ["youtube", "facebook", "instagram"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_CONTENT_TYPES = [
  "video",
  "short",
  "post",
  "photo",
  "image",
  "reel",
  "carousel",
  "story",
] as const;
export type SocialContentType = (typeof SOCIAL_CONTENT_TYPES)[number];

export const SOCIAL_APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type SocialApprovalStatus = (typeof SOCIAL_APPROVAL_STATUSES)[number];

export const SOCIAL_POST_STATUSES = [
  "draft",
  "pending_approval",
  "scheduled",
  "publishing",
  "published",
  "failed",
] as const;
export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number];

const socialMetricsSchema = new Schema(
  {
    views: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
    comments: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
    reach: { type: Number, default: 0 },
    impressions: { type: Number, default: 0 },
    engagement: { type: Number, default: 0 },
  },
  { _id: false }
);

const socialPostSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    platform: {
      type: String,
      enum: SOCIAL_PLATFORMS,
      required: true,
      lowercase: true,
      trim: true,
    },
    contentType: {
      type: String,
      enum: SOCIAL_CONTENT_TYPES,
      default: "post",
      lowercase: true,
      trim: true,
    },
    title: { type: String, default: "", trim: true },
    caption: { type: String, default: "", trim: true },
    mediaUrl: { type: String, default: "", trim: true },
    mediaUrls: { type: [String], default: [] },
    privacyStatus: {
      type: String,
      enum: ["public", "unlisted", "private"],
      default: "public",
      lowercase: true,
      trim: true,
    },
    tags: { type: [String], default: [] },
    projectId: { type: String, default: "", trim: true },
    connectionId: { type: String, default: "", trim: true },
    clientProfile: { type: String, default: "", trim: true },
    requireApproval: { type: Boolean, default: true },
    approvalStatus: {
      type: String,
      enum: SOCIAL_APPROVAL_STATUSES,
      default: "pending",
      lowercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: SOCIAL_POST_STATUSES,
      default: "pending_approval",
      lowercase: true,
      trim: true,
    },
    scheduledAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: "", trim: true },
    publishedAt: { type: Date, default: null },
    externalId: { type: String, default: "", trim: true },
    externalUrl: { type: String, default: "", trim: true },
    metrics: { type: socialMetricsSchema, default: () => ({}) },
    lastError: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: "__v" }
);

applySequentialId(socialPostSchema, "SOC", "socialposts");

export const SocialPost = model("SocialPost", socialPostSchema);
export type ISocialPost = InferSchemaType<typeof socialPostSchema>;
export type SocialPostDocument = ReturnType<(typeof SocialPost)["hydrate"]>;
