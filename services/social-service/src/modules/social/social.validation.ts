import { SOCIAL_CONTENT_TYPES, SOCIAL_PLATFORMS, type SocialContentType, type SocialPlatform } from "../../../../../shared/models";
import { AppError, str } from "../../../../../shared/utils";
import type { ApproveSocialPostBody, CreateSocialPostBody } from "./social.types";

const PLATFORM_MEDIA_RULES: Record<SocialPlatform, readonly SocialContentType[]> = {
  youtube: ["video", "short"],
  facebook: ["post", "photo", "image", "video", "reel", "story"],
  instagram: ["image", "photo", "reel", "carousel", "video", "post", "story"],
};

export const validatePlatformParam = (raw: unknown): SocialPlatform => {
  const clean = str(raw).toLowerCase();
  if (!(SOCIAL_PLATFORMS as readonly string[]).includes(clean)) {
    throw AppError.badRequest(`Platform must be one of: ${SOCIAL_PLATFORMS.join(", ")}`);
  }
  return clean as SocialPlatform;
};

export const normalizeContentType = (raw: unknown, platform: SocialPlatform): SocialContentType => {
  const fallback: SocialContentType =
    platform === "youtube" ? "video" : platform === "instagram" ? "image" : "post";
  const clean = str(raw).toLowerCase() || fallback;
  if (!(SOCIAL_CONTENT_TYPES as readonly string[]).includes(clean)) {
    throw AppError.badRequest(`Content type must be one of: ${SOCIAL_CONTENT_TYPES.join(", ")}`);
  }
  const typed = clean as SocialContentType;
  if (!PLATFORM_MEDIA_RULES[platform].includes(typed)) {
    throw AppError.badRequest(
      `${platform} supports only: ${PLATFORM_MEDIA_RULES[platform].join(", ")}`
    );
  }
  return typed;
};

export const validateCreateSocialPost = (body: Partial<CreateSocialPostBody>): void => {
  const platform = validatePlatformParam(body.platform);
  const contentType = normalizeContentType(body.contentType, platform);

  const title = str(body.title);
  const caption = str(body.caption || body.description);
  const mediaUrl = str(body.mediaUrl);
  const mediaUrls = Array.isArray(body.mediaUrls)
    ? body.mediaUrls.map((u) => str(u)).filter(Boolean)
    : str(body.mediaUrls)
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean);

  if (platform === "youtube") {
    if (!title) throw AppError.badRequest("YouTube video/Short title is required");
    if (!mediaUrl) throw AppError.badRequest("YouTube video/Short mediaUrl is required");
  } else if (platform === "instagram") {
    if (!mediaUrl && mediaUrls.length === 0) {
      throw AppError.badRequest("Instagram requires at least one image or video URL");
    }
    if (contentType === "carousel" && mediaUrls.length < 2) {
      throw AppError.badRequest("Instagram carousel requires at least 2 media URLs");
    }
  } else if (!caption && !title && !mediaUrl) {
    throw AppError.badRequest("Facebook post requires a caption/message or mediaUrl");
  }

  if (body.scheduledAt) {
    const dt = new Date(body.scheduledAt);
    if (Number.isNaN(dt.getTime())) {
      throw AppError.badRequest("scheduledAt must be a valid ISO date/time");
    }
  }
};

export const validateApprovalBody = (body: Partial<ApproveSocialPostBody>): "approved" | "rejected" => {
  const decision = str(body.decision || body.approvalStatus).toLowerCase();
  if (decision !== "approved" && decision !== "rejected") {
    throw AppError.badRequest("Approval decision must be 'approved' or 'rejected'");
  }
  if (decision === "rejected" && !str(body.rejectionReason)) {
    throw AppError.badRequest("Rejection reason is required when rejecting a post");
  }
  return decision;
};
