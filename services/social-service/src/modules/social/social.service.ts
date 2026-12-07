import mongoose from "mongoose";
import { ENV } from "../../../../../shared/config/env";
import { HTTP_STATUS } from "../../../../../shared/constants";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import {
  SocialPost,
  type SocialPostDocument,
  User,
} from "../../../../../shared/models";
import {
  AppError,
  baseListFilter,
  cache,
  CREATOR_POPULATE,
  fetchProjectCredentialsFromService,
  identifierFilter,
  logger,
  pagedResult,
  parseList,
  readPagination,
  resolveUserObjectId,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";
import * as facebookService from "./facebook.service";
import * as instagramService from "./instagram.service";
import type {
  ApproveSocialPostBody,
  CreateSocialPostBody,
  SocialAnalyticsQuery,
  SocialCredentials,
  SocialFeedItem,
  SocialMetricsSummary,
  SocialPostListQuery,
} from "./social.types";
import {
  normalizeContentType,
  validateApprovalBody,
  validateCreateSocialPost,
  validatePlatformParam,
} from "./social.validation";
import * as youtubeService from "./youtube.service";

const FALLBACK_CREATOR_ID = "6b0137ed6c60bbb7f740d4c4";

export interface CredentialOverrides {
  youtubeToken?: string;
  facebookToken?: string;
  instagramToken?: string;
  projectId?: string;
}

const cleanToken = (val?: string): string =>
  str(val).replace(/^(?:YOUTUBE_ACCESS_TOKEN|FACEBOOK_PAGE_ACCESS_TOKEN|INSTAGRAM_ACCESS_TOKEN|META_ACCESS_TOKEN|ACCESS_TOKEN|TOKEN)=/i, "").trim();

const parseMediaList = (mediaUrl?: string, mediaUrls?: string[] | string): string[] => {
  const fromArray = Array.isArray(mediaUrls)
    ? mediaUrls.map((u) => str(u)).filter(Boolean)
    : str(mediaUrls)
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean);
  if (fromArray.length > 0) return fromArray;
  const single = str(mediaUrl);
  return single ? [single] : [];
};

const emptyMetrics = (): SocialMetricsSummary => ({
  views: 0,
  likes: 0,
  comments: 0,
  shares: 0,
  reach: 0,
  impressions: 0,
  engagement: 0,
});

const sumMetrics = (list: SocialMetricsSummary[]): SocialMetricsSummary =>
  list.reduce(
    (acc, m) => ({
      views: acc.views + (m.views || 0),
      likes: acc.likes + (m.likes || 0),
      comments: acc.comments + (m.comments || 0),
      shares: acc.shares + (m.shares || 0),
      reach: acc.reach + (m.reach || 0),
      impressions: acc.impressions + (m.impressions || 0),
      engagement: acc.engagement + (m.engagement || 0),
    }),
    emptyMetrics()
  );

export const resolveSocialCredentials = async (
  overrides: CredentialOverrides = {}
): Promise<{ creds: SocialCredentials; project: { id: string; title?: string } | null }> => {
  const projectCreds = await fetchProjectCredentialsFromService(
    "socialmedia",
    overrides.projectId,
    "social-service"
  );
  const specs = projectCreds?.specs ?? {};

  const creds: SocialCredentials = {
    youtubeToken: cleanToken(overrides.youtubeToken) || cleanToken(specs.YOUTUBE_ACCESS_TOKEN),
    youtubeRefreshToken: str(specs.YOUTUBE_REFRESH_TOKEN),
    youtubeClientId: str(specs.YOUTUBE_CLIENT_ID),
    youtubeClientSecret: str(specs.YOUTUBE_CLIENT_SECRET),
    youtubeRedirectUri:
      str(specs.YOUTUBE_REDIRECT_URI) || "http://localhost:5000/api/social/youtube/oauth/callback",
    youtubeChannelId: str(specs.YOUTUBE_CHANNEL_ID),
    youtubeApiKey: str(specs.YOUTUBE_API_KEY),
    metaAppId: str(specs.META_APP_ID) || str(ENV.META_APP_ID),
    metaAppSecret: str(specs.META_APP_SECRET) || str(ENV.META_APP_SECRET),
    metaRedirectUri:
      str(specs.META_REDIRECT_URI) || "http://localhost:5000/api/social/facebook/oauth/callback",
    metaGraphVersion: str(specs.META_GRAPH_VERSION) || str(ENV.META_GRAPH_VERSION) || "v22.0",
    facebookPageId: str(specs.FACEBOOK_PAGE_ID),
    facebookToken:
      cleanToken(overrides.facebookToken) ||
      cleanToken(specs.FACEBOOK_PAGE_ACCESS_TOKEN) ||
      cleanToken(specs.META_ACCESS_TOKEN),
    instagramAccountId: str(specs.INSTAGRAM_BUSINESS_ACCOUNT_ID) || str(specs.IG_ACCOUNT_ID),
    instagramToken:
      cleanToken(overrides.instagramToken) ||
      cleanToken(specs.INSTAGRAM_ACCESS_TOKEN) ||
      cleanToken(specs.META_ACCESS_TOKEN),
    instagramRedirectUri:
      str(specs.INSTAGRAM_REDIRECT_URI) || "http://localhost:5000/api/social/instagram/oauth/callback",
  };

  return {
    creds,
    project: projectCreds?.projectId
      ? { id: projectCreds.projectId, title: projectCreds.projectTitle }
      : null,
  };
};

const platformConfiguredMap = (creds: SocialCredentials) => ({
  youtube: Boolean(
    creds.youtubeToken ||
      (creds.youtubeRefreshToken && creds.youtubeClientId && creds.youtubeClientSecret) ||
      (creds.youtubeApiKey && creds.youtubeChannelId)
  ),
  facebook: Boolean(creds.facebookPageId && creds.facebookToken),
  instagram: Boolean(creds.instagramAccountId && creds.instagramToken),
});

export const getStatus = async (overrides: CredentialOverrides = {}) => {
  const { creds, project } = await resolveSocialCredentials(overrides);
  const platforms = platformConfiguredMap(creds);
  return {
    configured: platforms.youtube || platforms.facebook || platforms.instagram,
    project,
    platforms,
    oauthReady: {
      youtube: Boolean(creds.youtubeClientId && creds.youtubeRedirectUri),
      facebook: Boolean(creds.metaAppId && creds.metaRedirectUri),
      instagram: Boolean(creds.metaAppId && (creds.instagramRedirectUri || creds.metaRedirectUri)),
    },
  };
};

export const getOAuthUrl = async (platformRaw: string, overrides: CredentialOverrides = {}) => {
  const platform = validatePlatformParam(platformRaw);
  const { creds } = await resolveSocialCredentials(overrides);
  if (platform === "youtube") return { platform, url: youtubeService.getYoutubeOAuthUrl(creds) };
  if (platform === "facebook") return { platform, url: facebookService.getFacebookOAuthUrl(creds) };
  return { platform, url: instagramService.getInstagramOAuthUrl(creds) };
};

export const exchangeOAuthCode = async (
  platformRaw: string,
  code: string,
  redirectUri?: string,
  overrides: CredentialOverrides = {}
) => {
  const platform = validatePlatformParam(platformRaw);
  if (!str(code)) throw AppError.badRequest("OAuth authorization code is required");
  const { creds } = await resolveSocialCredentials(overrides);

  if (platform === "youtube") {
    return { platform, ...(await youtubeService.exchangeYoutubeCode(code, creds, redirectUri)) };
  }
  if (platform === "facebook") {
    return { platform, ...(await facebookService.exchangeFacebookCode(code, creds, redirectUri)) };
  }
  return { platform, ...(await instagramService.exchangeInstagramCode(code, creds, redirectUri)) };
};

const safeSection = async <T>(fn: () => Promise<T>, fallback: T) => {
  try {
    return { ok: true, data: await fn(), error: "" };
  } catch (err) {
    return {
      ok: false,
      data: fallback,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

export const getFeed = async (platformFilter?: string, overrides: CredentialOverrides = {}) => {
  const { creds } = await resolveSocialCredentials(overrides);
  const platforms = platformConfiguredMap(creds);
  const target = str(platformFilter).toLowerCase() || "all";

  const errors: Record<string, string> = {};
  const [ytRes, fbRes, igRes] = await Promise.all([
    (target === "all" || target === "youtube") && platforms.youtube
      ? safeSection(() => youtubeService.fetchVideos(creds, 20), { configured: true, channel: null, videos: [] as SocialFeedItem[] })
      : Promise.resolve({ ok: true, data: { configured: platforms.youtube, channel: null, videos: [] as SocialFeedItem[] }, error: "" }),
    (target === "all" || target === "facebook") && platforms.facebook
      ? safeSection(() => facebookService.fetchPosts(creds, 20), { configured: true, posts: [] as SocialFeedItem[] })
      : Promise.resolve({ ok: true, data: { configured: platforms.facebook, posts: [] as SocialFeedItem[] }, error: "" }),
    (target === "all" || target === "instagram") && platforms.instagram
      ? safeSection(() => instagramService.fetchMedia(creds, 20), { configured: true, media: [] as SocialFeedItem[] })
      : Promise.resolve({ ok: true, data: { configured: platforms.instagram, media: [] as SocialFeedItem[] }, error: "" }),
  ]);

  if (!ytRes.ok && ytRes.error) errors.youtube = ytRes.error;
  if (!fbRes.ok && fbRes.error) errors.facebook = fbRes.error;
  if (!igRes.ok && igRes.error) errors.instagram = igRes.error;

  const items = [...ytRes.data.videos, ...fbRes.data.posts, ...igRes.data.media].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  return {
    items,
    counts: {
      youtube: ytRes.data.videos.length,
      facebook: fbRes.data.posts.length,
      instagram: igRes.data.media.length,
      total: items.length,
    },
    errors,
  };
};

export const getAnalytics = async (query: SocialAnalyticsQuery = {}, overrides: CredentialOverrides = {}) => {
  const { creds, project } = await resolveSocialCredentials({ ...overrides, projectId: overrides.projectId || query.projectId });
  const platforms = platformConfiguredMap(creds);
  const target = str(query.platform).toLowerCase() || "all";

  const errors: Record<string, string> = {};
  const [ytRes, fbRes, igRes] = await Promise.all([
    (target === "all" || target === "youtube") && platforms.youtube
      ? safeSection(
          () => youtubeService.fetchAnalytics(creds, { startDate: query.startDate, endDate: query.endDate }),
          null
        )
      : Promise.resolve({ ok: true, data: null, error: "" }),
    (target === "all" || target === "facebook") && platforms.facebook
      ? safeSection(() => facebookService.fetchInsights(creds), null)
      : Promise.resolve({ ok: true, data: null, error: "" }),
    (target === "all" || target === "instagram") && platforms.instagram
      ? safeSection(() => instagramService.fetchInsights(creds), null)
      : Promise.resolve({ ok: true, data: null, error: "" }),
  ]);

  if (!ytRes.ok && ytRes.error) errors.youtube = ytRes.error;
  if (!fbRes.ok && fbRes.error) errors.facebook = fbRes.error;
  if (!igRes.ok && igRes.error) errors.instagram = igRes.error;

  const perPlatform = {
    youtube: ytRes.data,
    facebook: fbRes.data,
    instagram: igRes.data,
  };

  const totals = sumMetrics([
    ytRes.data?.metrics ?? emptyMetrics(),
    fbRes.data?.metrics ?? emptyMetrics(),
    igRes.data?.metrics ?? emptyMetrics(),
  ]);

  return {
    project,
    platforms,
    totals,
    perPlatform,
    errors,
    fetchedAt: new Date().toISOString(),
  };
};

export const getOverview = async (overrides: CredentialOverrides = {}) => {
  const [status, feed, analytics, queueStats] = await Promise.all([
    getStatus(overrides),
    getFeed("all", overrides),
    getAnalytics({}, overrides),
    mongoose.connection.readyState === mongoose.ConnectionStates.connected
      ? Promise.all([
          SocialPost.countDocuments({ isDeleted: false }),
          SocialPost.countDocuments({ isDeleted: false, approvalStatus: "pending" }),
          SocialPost.countDocuments({ isDeleted: false, status: "scheduled" }),
          SocialPost.countDocuments({ isDeleted: false, status: "published" }),
          SocialPost.find({ isDeleted: false })
            .populate("createdBy", CREATOR_POPULATE)
            .populate("approvedBy", CREATOR_POPULATE)
            .sort({ createdAt: -1 })
            .limit(20)
            .lean(),
        ])
      : Promise.resolve([0, 0, 0, 0, []] as const),
  ]);

  const [totalPosts, pendingApprovalCount, scheduledCount, publishedCount, queue] = queueStats;

  return {
    configured: status.configured,
    project: status.project,
    platforms: status.platforms,
    oauthReady: status.oauthReady,
    summary: {
      totalQueue: totalPosts,
      pendingApprovalCount,
      scheduledCount,
      publishedCount,
      feedCount: feed.counts.total,
      totals: analytics.totals,
    },
    feed: feed.items,
    feedCounts: feed.counts,
    analytics,
    queue,
    errors: { ...feed.errors, ...analytics.errors },
    fetchedAt: new Date().toISOString(),
  };
};

const resolveCreatorObjectId = async (creatorIdentifier?: unknown): Promise<mongoose.Types.ObjectId> => {
  const resolved = await resolveUserObjectId(creatorIdentifier);
  if (resolved) return new mongoose.Types.ObjectId(resolved);
  try {
    const fallbackUser = await User.findOne({ isDeleted: false }).select("_id").lean();
    if (fallbackUser?._id) return new mongoose.Types.ObjectId(String(fallbackUser._id));
  } catch {
    /* ignore */
  }
  return new mongoose.Types.ObjectId(FALLBACK_CREATOR_ID);
};

const findPost = async (identifier: string): Promise<SocialPostDocument> => {
  const post = await SocialPost.findOne(identifierFilter(identifier));
  if (!post) throw AppError.notFound("Social post not found");
  return post;
};

const dispatchToPlatform = async (post: SocialPostDocument, creds: SocialCredentials) => {
  const mediaList = parseMediaList(post.mediaUrl, post.mediaUrls);
  const primaryUrl = post.mediaUrl || mediaList[0] || "";
  const caption = post.caption || post.title || "";

  if (post.platform === "youtube") {
    return youtubeService.publishVideoOrShort(
      {
        title: post.title || caption.slice(0, 80) || "Untitled Video",
        description: caption,
        mediaUrl: primaryUrl,
        isShort: post.contentType === "short",
        privacyStatus: (post.privacyStatus as "public" | "unlisted" | "private") || "public",
        tags: Array.isArray(post.tags) ? post.tags : [],
      },
      creds
    );
  }

  if (post.platform === "facebook") {
    return facebookService.publishPageContent(
      {
        contentType: post.contentType,
        message: caption || post.title,
        mediaUrl: primaryUrl || undefined,
      },
      creds
    );
  }

  return instagramService.publishMedia(
    {
      contentType: post.contentType,
      caption,
      mediaUrl: primaryUrl,
      mediaUrls: mediaList,
    },
    creds
  );
};

export const createSocialPost = async (
  body: CreateSocialPostBody,
  creatorIdentifier?: unknown,
  overrides: CredentialOverrides = {}
) => {
  validateCreateSocialPost(body);
  const platform = validatePlatformParam(body.platform);
  const contentType = normalizeContentType(body.contentType, platform);
  const mediaList = parseMediaList(body.mediaUrl, body.mediaUrls);
  const createdBy = await resolveCreatorObjectId(creatorIdentifier || body.createdBy || body.userId);
  const requireApproval = body.requireApproval !== undefined ? toBool(body.requireApproval) : true;
  const publishNow = toBool(body.publishNow);
  const scheduledDate = body.scheduledAt ? new Date(body.scheduledAt) : null;

  const isAutoApproved = !requireApproval && publishNow;
  const initialApproval = isAutoApproved ? "approved" : "pending";
  const initialStatus = isAutoApproved
    ? "publishing"
    : scheduledDate
    ? "pending_approval"
    : "pending_approval";

  const post = await SocialPost.create({
    platform,
    contentType,
    title: str(body.title),
    caption: str(body.caption || body.description),
    mediaUrl: str(body.mediaUrl) || mediaList[0] || "",
    mediaUrls: mediaList,
    privacyStatus: (str(body.privacyStatus).toLowerCase() || "public") as "public" | "unlisted" | "private",
    tags: parseList(body.tags),
    projectId: str(body.projectId || overrides.projectId),
    requireApproval,
    approvalStatus: initialApproval,
    status: initialStatus,
    scheduledAt: scheduledDate,
    ...(isAutoApproved ? { approvedBy: createdBy, approvedAt: new Date() } : {}),
    createdBy,
    isActive: body.isActive !== undefined ? toBool(body.isActive) : true,
  });

  cache.invalidate("social_posts");
  logger.info(`SOCIAL_POST_CREATED: ${post.id} (${post.platform}/${post.contentType})`);
  eventBus.publish(DOMAIN_EVENTS.SOCIAL_POST_CREATED, {
    entityId: post.id,
    actorId: String(createdBy),
    metadata: { platform: post.platform, contentType: post.contentType },
  });

  if (isAutoApproved) {
    return publishSocialPost(post.id, overrides);
  }

  await post.populate("createdBy", CREATOR_POPULATE);
  return post;
};

export const getSocialPosts = async (query: SocialPostListQuery = {}) => {
  return cache.wrap(
    "social_posts",
    query as Record<string, unknown>,
    async () => {
      const filter: Filter = {
        ...baseListFilter(query),
        ...searchFilter(query.search, ["id", "title", "caption", "platform", "contentType"]),
      };
      const platform = str(query.platform).toLowerCase();
      if (platform && platform !== "all") filter.platform = platform;
      const status = str(query.status).toLowerCase();
      if (status && status !== "all") filter.status = status;
      const approval = str(query.approvalStatus).toLowerCase();
      if (approval && approval !== "all") filter.approvalStatus = approval;
      if (str(query.projectId)) filter.projectId = str(query.projectId);

      const paging = readPagination(query, 20, true);
      const [posts, total] = await Promise.all([
        SocialPost.find(filter)
          .populate("createdBy", CREATOR_POPULATE)
          .populate("approvedBy", CREATOR_POPULATE)
          .sort({ createdAt: -1 })
          .skip(paging.skip)
          .limit(paging.limit)
          .lean(),
        SocialPost.countDocuments(filter),
      ]);

      return pagedResult("posts", posts, total, paging);
    },
    30
  );
};

export const updateSocialPost = async (identifier: string, body: CreateSocialPostBody) => {
  const post = await findPost(identifier);
  if (post.status === "published") {
    throw AppError.badRequest("Published posts cannot be edited in the queue");
  }

  if (body.platform !== undefined) post.platform = validatePlatformParam(body.platform);
  if (body.contentType !== undefined) post.contentType = normalizeContentType(body.contentType, post.platform);
  if (body.title !== undefined) post.title = str(body.title);
  if (body.caption !== undefined || body.description !== undefined) {
    post.caption = str(body.caption || body.description);
  }
  if (body.mediaUrl !== undefined || body.mediaUrls !== undefined) {
    const mediaList = parseMediaList(body.mediaUrl, body.mediaUrls);
    post.mediaUrl = str(body.mediaUrl) || mediaList[0] || "";
    post.mediaUrls = mediaList;
  }
  if (body.scheduledAt !== undefined) {
    post.scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
  }
  if (body.privacyStatus !== undefined) {
    post.privacyStatus = (str(body.privacyStatus).toLowerCase() || "public") as "public" | "unlisted" | "private";
  }
  if (body.tags !== undefined) post.set("tags", parseList(body.tags));
  if (body.isActive !== undefined) post.isActive = toBool(body.isActive);

  await post.save();
  await post.populate("createdBy", CREATOR_POPULATE);
  cache.invalidate("social_posts");
  return post;
};

export const approveSocialPost = async (
  identifier: string,
  body: ApproveSocialPostBody,
  actorIdentifier?: unknown,
  overrides: CredentialOverrides = {}
) => {
  const decision = validateApprovalBody(body);
  const post = await findPost(identifier);
  const actorObjId = await resolveCreatorObjectId(actorIdentifier);

  post.approvalStatus = decision;
  post.approvedBy = actorObjId;
  post.approvedAt = new Date();
  post.rejectionReason = decision === "rejected" ? str(body.rejectionReason) : "";

  if (decision === "rejected") {
    post.status = "draft";
  } else if (post.scheduledAt && post.scheduledAt.getTime() > Date.now() && !toBool(body.publishNow)) {
    post.status = "scheduled";
  } else {
    post.status = "scheduled";
  }

  await post.save();
  cache.invalidate("social_posts");
  logger.info(`SOCIAL_POST_${decision.toUpperCase()}: ${post.id}`);
  eventBus.publish(DOMAIN_EVENTS.SOCIAL_POST_APPROVED, {
    entityId: post.id,
    actorId: String(actorObjId),
    metadata: { decision },
  });

  if (decision === "approved" && toBool(body.publishNow)) {
    return publishSocialPost(post.id, overrides);
  }

  await post.populate("createdBy", CREATOR_POPULATE);
  await post.populate("approvedBy", CREATOR_POPULATE);
  return post;
};

export const publishSocialPost = async (
  identifier: string,
  overrides: CredentialOverrides = {}
) => {
  const post = await findPost(identifier);
  if (post.requireApproval !== false && post.approvalStatus !== "approved") {
    throw AppError.badRequest("Admin approval is required before publishing this post");
  }

  const { creds } = await resolveSocialCredentials({
    ...overrides,
    projectId: overrides.projectId || post.projectId || undefined,
  });

  post.status = "publishing";
  post.lastError = "";
  await post.save();

  try {
    const published = await dispatchToPlatform(post, creds);
    post.status = "published";
    post.publishedAt = new Date();
    post.externalId = str(published.externalId);
    post.externalUrl = str(published.externalUrl);
    await post.save();

    cache.invalidate("social_posts");
    logger.info(`SOCIAL_POST_PUBLISHED: ${post.id} -> ${post.platform} (${post.externalId})`);
    eventBus.publish(DOMAIN_EVENTS.SOCIAL_POST_PUBLISHED, {
      entityId: post.id,
      metadata: { platform: post.platform, externalId: post.externalId },
    });

    await post.populate("createdBy", CREATOR_POPULATE);
    await post.populate("approvedBy", CREATOR_POPULATE);
    return post;
  } catch (err) {
    post.status = "failed";
    post.lastError = err instanceof Error ? err.message : String(err);
    await post.save();
    cache.invalidate("social_posts");
    throw err instanceof AppError
      ? err
      : new AppError(post.lastError || "Failed to publish post", HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
};

export const deleteSocialPost = async (identifier: string, permanent = false) => {
  const post = await findPost(identifier);
  cache.invalidate("social_posts");

  if (permanent || post.isDeleted) {
    await SocialPost.deleteOne({ _id: post._id });
    eventBus.publish(DOMAIN_EVENTS.SOCIAL_POST_DELETED, { entityId: post.id, metadata: { permanent: true } });
    return { deleted: true, message: `Post ${post.id} permanently removed` };
  }

  post.isDeleted = true;
  await post.save();
  eventBus.publish(DOMAIN_EVENTS.SOCIAL_POST_DELETED, { entityId: post.id, metadata: { permanent: false } });
  return { deleted: true, message: `Post ${post.id} deleted` };
};

/** Publishes any approved scheduled posts whose scheduledAt timestamp has passed. */
export const processScheduledSocialPosts = async (): Promise<number> => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return 0;

  const due = await SocialPost.find({
    isDeleted: false,
    status: "scheduled",
    approvalStatus: "approved",
    scheduledAt: { $lte: new Date() },
  })
    .select("id")
    .limit(10)
    .lean();

  let count = 0;
  for (const item of due) {
    try {
      await publishSocialPost(item.id);
      count++;
    } catch (err) {
      logger.error(
        `[SOCIAL SCHEDULER] Failed ${item.id}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  return count;
};
