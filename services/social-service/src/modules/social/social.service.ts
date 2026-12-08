import mongoose from "mongoose";
import { ENV } from "../../../../../shared/config/env";
import { HTTP_STATUS } from "../../../../../shared/constants";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import {
  Project,
  SocialConnection,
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
  connectionId?: string;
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

  const usingEnvMetaApp = !(str(specs.META_APP_ID) || str(specs.FACEBOOK_APP_ID));
  const rawConfigId = str(specs.META_CONFIG_ID) || (usingEnvMetaApp ? str(ENV.META_CONFIG_ID) : "");
  const cleanConfigId = /^your_config_id$/i.test(rawConfigId) ? "" : rawConfigId.replace(/^META_CONFIG_ID=/i, "").trim();

  const creds: SocialCredentials = {
    youtubeToken: cleanToken(overrides.youtubeToken) || cleanToken(specs.YOUTUBE_ACCESS_TOKEN),
    youtubeRefreshToken: str(specs.YOUTUBE_REFRESH_TOKEN),
    youtubeClientId: str(specs.YOUTUBE_CLIENT_ID) || str(process.env.YOUTUBE_CLIENT_ID),
    youtubeClientSecret: str(specs.YOUTUBE_CLIENT_SECRET) || str(process.env.YOUTUBE_CLIENT_SECRET),
    youtubeRedirectUri:
      str(specs.YOUTUBE_REDIRECT_URI) || "http://localhost:5000/api/social/youtube/oauth/callback",
    youtubeChannelId: str(specs.YOUTUBE_CHANNEL_ID),
    youtubeApiKey: str(specs.YOUTUBE_API_KEY) || str(process.env.YOUTUBE_API_KEY),
    metaAppId: str(specs.META_APP_ID) || str(ENV.META_APP_ID),
    metaAppSecret: str(specs.META_APP_SECRET) || str(ENV.META_APP_SECRET),
    metaRedirectUri:
      str(specs.META_REDIRECT_URI) || "http://localhost:5000/api/social/facebook/oauth/callback",
    metaGraphVersion: str(specs.META_GRAPH_VERSION) || str(ENV.META_GRAPH_VERSION) || "v27.0",
    metaConfigId: cleanConfigId || undefined,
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

  if (str(overrides.connectionId) && mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    const conn = await SocialConnection.findOne({
      ...identifierFilter(str(overrides.connectionId)),
      isDeleted: false,
      isActive: true,
    })
      .select("+accessToken +refreshToken")
      .lean();
    if (conn) {
      if (conn.platform === "facebook") {
        if (conn.externalAccountId) creds.facebookPageId = conn.externalAccountId;
        if (conn.accessToken) creds.facebookToken = cleanToken(conn.accessToken);
      } else if (conn.platform === "instagram") {
        if (conn.externalAccountId) creds.instagramAccountId = conn.externalAccountId;
        if (conn.accessToken) creds.instagramToken = cleanToken(conn.accessToken);
      } else if (conn.platform === "youtube") {
        if (conn.externalAccountId) creds.youtubeChannelId = conn.externalAccountId;
        if (conn.accessToken) creds.youtubeToken = cleanToken(conn.accessToken);
        if (conn.refreshToken) creds.youtubeRefreshToken = str(conn.refreshToken);
      }
    }
  }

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

export const getOAuthUrl = async (
  platformRaw: string,
  overrides: CredentialOverrides = {},
  options: { redirectUri?: string; clientProfile?: string } = {}
) => {
  const platform = validatePlatformParam(platformRaw);
  const { creds, project } = await resolveSocialCredentials(overrides);
  const state = JSON.stringify({
    platform,
    projectId: project?.id || overrides.projectId || "",
    clientProfile: options.clientProfile || "Workspace Default",
  });
  if (platform === "youtube") {
    return { platform, url: youtubeService.getYoutubeOAuthUrl(creds, state, options.redirectUri) };
  }
  if (platform === "facebook") {
    return { platform, url: facebookService.getFacebookOAuthUrl(creds, state, options.redirectUri) };
  }
  return { platform, url: instagramService.getInstagramOAuthUrl(creds, state, options.redirectUri) };
};

const upsertProjectSpecs = async (
  projectId: string | undefined,
  updates: Record<string, string>,
  fallbackTitle: string
): Promise<string> => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return str(projectId);
  const cleanUpdates = Object.fromEntries(Object.entries(updates).filter(([, v]) => Boolean(str(v))));
  if (Object.keys(cleanUpdates).length === 0) return str(projectId);

  let doc = projectId
    ? await Project.findOne({ type: "socialmedia", isDeleted: false, ...identifierFilter(projectId) })
    : await Project.findOne({ type: "socialmedia", isActive: true, isDeleted: false }).sort({ createdAt: -1 });

  if (!doc) {
    doc = await Project.create({
      title: fallbackTitle,
      description: "Connected Social Media Channels",
      type: "socialmedia",
      specifications: Object.entries(cleanUpdates).map(([name, token]) => ({ name, token })),
      isActive: true,
    });
    return doc.id;
  }

  const map = new Map<string, string>();
  for (const item of doc.specifications) {
    if (item.name && item.token) map.set(item.name.toUpperCase(), item.token);
  }
  for (const [k, v] of Object.entries(cleanUpdates)) {
    map.set(k.toUpperCase(), v);
  }
  doc.set(
    "specifications",
    Array.from(map.entries()).map(([name, token]) => ({ name, token }))
  );
  doc.isActive = true;
  await doc.save();
  return doc.id;
};

const upsertConnectionRecord = async (input: {
  platform: "facebook" | "instagram" | "youtube";
  projectId?: string;
  clientProfile?: string;
  externalAccountId: string;
  handle: string;
  username?: string;
  name: string;
  displayName?: string;
  avatar?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: Date | null;
  modeLabel?: string;
  stats?: Record<string, number>;
}) => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return null;
  const projectId = str(input.projectId);
  const existing = await SocialConnection.findOne({
    platform: input.platform,
    externalAccountId: input.externalAccountId,
    ...(projectId ? { projectId } : {}),
  });

  if (existing) {
    existing.isDeleted = false;
    existing.isActive = true;
    existing.status = "connected";
    if (projectId) existing.projectId = projectId;
    if (input.clientProfile) existing.clientProfile = input.clientProfile;
    if (input.handle) existing.handle = input.handle;
    if (input.username !== undefined) existing.username = input.username;
    if (input.name) existing.name = input.name;
    if (input.displayName) existing.displayName = input.displayName;
    if (input.avatar) existing.avatar = input.avatar;
    if (input.accessToken) existing.accessToken = input.accessToken;
    if (input.refreshToken) existing.refreshToken = input.refreshToken;
    if (input.expiresAt !== undefined) existing.expiresAt = input.expiresAt;
    if (input.modeLabel) existing.modeLabel = input.modeLabel;
    if (input.stats) existing.set("stats", { ...(existing.stats || {}), ...input.stats });
    await existing.save();
    return SocialConnection.findById(existing._id).lean();
  }

  const created = await SocialConnection.create({
    platform: input.platform,
    projectId,
    clientProfile: input.clientProfile || "Workspace Default",
    externalAccountId: input.externalAccountId,
    handle: input.handle,
    username: input.username || input.handle.replace(/^@/, ""),
    name: input.name,
    displayName: input.displayName || input.name,
    avatar: input.avatar || "",
    accessToken: input.accessToken || "",
    refreshToken: input.refreshToken || "",
    expiresAt: input.expiresAt ?? null,
    modeLabel: input.modeLabel || "Live OAuth",
    stats: input.stats || {},
    status: "connected",
    isActive: true,
  });
  return SocialConnection.findById(created._id).lean();
};

const inflightOAuthExchanges = new Map<string, Promise<unknown>>();
const recentOAuthExchanges = new Map<string, { value: unknown; expiresAt: number }>();

const performExchangeOAuthCode = async (
  platformRaw: string,
  code: string,
  redirectUri?: string,
  overrides: CredentialOverrides = {},
  clientProfile = "Workspace Default"
) => {
  const platform = validatePlatformParam(platformRaw);
  if (!str(code)) throw AppError.badRequest("OAuth authorization code is required");
  const { creds, project } = await resolveSocialCredentials(overrides);
  const projectId = project?.id || overrides.projectId;

  if (platform === "youtube") {
    const tokenRes = await youtubeService.exchangeYoutubeCode(code, creds, redirectUri);
    const channelRes = await youtubeService
      .fetchVideos({ ...creds, youtubeToken: tokenRes.access_token }, 1)
      .catch(() => ({ channel: null }));
    const ch = channelRes.channel as {
      id?: string;
      snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
      statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
    } | null;

    const channelId = str(ch?.id || creds.youtubeChannelId || "youtube-channel");
    const savedProjectId = await upsertProjectSpecs(
      projectId,
      {
        YOUTUBE_ACCESS_TOKEN: tokenRes.access_token,
        ...(tokenRes.refresh_token ? { YOUTUBE_REFRESH_TOKEN: tokenRes.refresh_token } : {}),
        ...(ch?.id ? { YOUTUBE_CHANNEL_ID: ch.id } : {}),
      },
      `YouTube - ${ch?.snippet?.title || "Channel"}`
    );
    const connection = await upsertConnectionRecord({
      platform: "youtube",
      projectId: savedProjectId,
      clientProfile,
      externalAccountId: channelId,
      handle: ch?.snippet?.customUrl || `@${(ch?.snippet?.title || "youtube").replace(/\s+/g, "").toLowerCase()}`,
      name: ch?.snippet?.title || "YouTube Channel",
      displayName: ch?.snippet?.title || "YouTube Channel",
      avatar: ch?.snippet?.thumbnails?.default?.url || "",
      accessToken: tokenRes.access_token,
      refreshToken: tokenRes.refresh_token || "",
      expiresAt: tokenRes.expires_in ? new Date(Date.now() + tokenRes.expires_in * 1000) : null,
      modeLabel: "Live OAuth",
      stats: {
        subscribers: Number(ch?.statistics?.subscriberCount || 0),
        views: Number(ch?.statistics?.viewCount || 0),
        videos: Number(ch?.statistics?.videoCount || 0),
      },
    });
    return { platform, ...tokenRes, channel: ch, connection };
  }

  if (platform === "facebook") {
    const fbRes = await facebookService.exchangeFacebookCode(code, creds, redirectUri);
    const createdConnections = [];
    let savedProjectId = projectId || "";
    const firstPage = fbRes.pages[0];
    if (firstPage?.id && firstPage?.access_token) {
      savedProjectId = await upsertProjectSpecs(
        projectId,
        {
          FACEBOOK_PAGE_ID: firstPage.id,
          FACEBOOK_PAGE_ACCESS_TOKEN: firstPage.access_token,
          META_ACCESS_TOKEN: fbRes.access_token,
        },
        `Facebook - ${firstPage.name}`
      );
    }
    for (const p of fbRes.pages) {
      const conn = await upsertConnectionRecord({
        platform: "facebook",
        projectId: savedProjectId,
        clientProfile,
        externalAccountId: p.id,
        handle: p.name || p.id,
        name: p.name || `Page ${p.id}`,
        displayName: p.name || `Page ${p.id}`,
        avatar: p.picture?.data?.url || "",
        accessToken: p.access_token || fbRes.access_token,
        modeLabel: "Live OAuth",
        stats: {
          followers: Number(p.followers_count || p.fan_count || 0),
          likes: Number(p.fan_count || 0),
        },
      });
      if (conn) createdConnections.push(conn);

      if (p.instagram_business_account?.id) {
        const ig = p.instagram_business_account;
        savedProjectId = await upsertProjectSpecs(
          savedProjectId || projectId,
          {
            INSTAGRAM_BUSINESS_ACCOUNT_ID: ig.id,
            INSTAGRAM_ACCESS_TOKEN: p.access_token || fbRes.access_token,
          },
          `Instagram @${ig.username || ig.name || ig.id}`
        );
        await upsertConnectionRecord({
          platform: "instagram",
          projectId: savedProjectId,
          clientProfile,
          externalAccountId: ig.id,
          handle: ig.username ? `@${ig.username}` : ig.name || ig.id,
          username: ig.username || "",
          name: ig.name || ig.username || ig.id,
          displayName: ig.name || ig.username || "Instagram Account",
          avatar: ig.profile_picture_url || "",
          accessToken: p.access_token || fbRes.access_token,
          modeLabel: "Live OAuth",
        });
      }
    }
    return { platform, ...fbRes, connection: createdConnections[0] || null, connections: createdConnections };
  }

  const igRes = await instagramService.exchangeInstagramCode(code, creds, redirectUri);
  const igPage = igRes.accounts.find((a) => a.instagram_business_account?.id);
  const ig = igPage?.instagram_business_account;
  const igToken = str(igPage?.access_token) || igRes.access_token;
  let connection = null;
  if (ig?.id) {
    const savedProjectId = await upsertProjectSpecs(
      projectId,
      {
        INSTAGRAM_BUSINESS_ACCOUNT_ID: ig.id,
        INSTAGRAM_ACCESS_TOKEN: igToken,
        META_ACCESS_TOKEN: igRes.access_token,
      },
      `Instagram @${ig.username || ig.name || ig.id}`
    );
    connection = await upsertConnectionRecord({
      platform: "instagram",
      projectId: savedProjectId,
      clientProfile,
      externalAccountId: ig.id,
      handle: ig.username ? `@${ig.username}` : ig.name || ig.id,
      username: ig.username || "",
      name: ig.name || ig.username || ig.id,
      displayName: ig.name || ig.username || "Instagram Account",
      avatar: ig.profile_picture_url || "",
      accessToken: igToken,
      modeLabel: "Live OAuth",
    });
  }
  return { platform, ...igRes, connection };
};

export const exchangeOAuthCode = async (
  platformRaw: string,
  code: string,
  redirectUri?: string,
  overrides: CredentialOverrides = {},
  clientProfile = "Workspace Default"
) => {
  const cleanCode = str(code);
  const key = `${validatePlatformParam(platformRaw)}:${cleanCode}`;
  const cached = recentOAuthExchanges.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as ReturnType<typeof performExchangeOAuthCode>;
  }
  const existing = inflightOAuthExchanges.get(key);
  if (existing) {
    return existing as ReturnType<typeof performExchangeOAuthCode>;
  }

  const job = performExchangeOAuthCode(platformRaw, cleanCode, redirectUri, overrides, clientProfile)
    .then((result) => {
      recentOAuthExchanges.set(key, { value: result, expiresAt: Date.now() + 60_000 });
      inflightOAuthExchanges.delete(key);
      return result;
    })
    .catch((err) => {
      inflightOAuthExchanges.delete(key);
      throw err;
    });

  inflightOAuthExchanges.set(key, job);
  return job;
};

export const getConnections = async (
  platformFilter?: string,
  overrides: CredentialOverrides = {}
) => {
  const { creds, project } = await resolveSocialCredentials(overrides);
  const projectId = project?.id || str(overrides.projectId);
  const filterPlatform = str(platformFilter).toLowerCase();

  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    if (creds.facebookPageId && creds.facebookToken) {
      const existsFb = await SocialConnection.exists({
        platform: "facebook",
        externalAccountId: creds.facebookPageId,
        isDeleted: false,
      });
      if (!existsFb) {
        const fbInfo = await facebookService
          .fetchInsights(creds)
          .catch(() => ({ page: { id: creds.facebookPageId, name: project?.title || "Facebook Page" }, postsCount: 0 }));
        const pg = fbInfo.page as { id?: string; name?: string; fan_count?: number; followers_count?: number };
        await upsertConnectionRecord({
          platform: "facebook",
          projectId,
          externalAccountId: creds.facebookPageId,
          handle: pg?.name || creds.facebookPageId,
          name: pg?.name || "Facebook Page",
          displayName: pg?.name || "Facebook Page",
          accessToken: creds.facebookToken,
          modeLabel: "Project Credentials",
          stats: {
            followers: Number(pg?.followers_count || pg?.fan_count || 0),
            likes: Number(pg?.fan_count || 0),
            posts: Number((fbInfo as { postsCount?: number }).postsCount || 0),
          },
        });
      }
    }

    if (creds.instagramAccountId && creds.instagramToken) {
      const existsIg = await SocialConnection.exists({
        platform: "instagram",
        externalAccountId: creds.instagramAccountId,
        isDeleted: false,
      });
      if (!existsIg) {
        const igInfo = await instagramService
          .fetchInsights(creds)
          .catch(() => ({ account: { id: creds.instagramAccountId, username: project?.title }, mediaCount: 0 }));
        const acc = igInfo.account as {
          id?: string;
          username?: string;
          name?: string;
          followers_count?: number;
          media_count?: number;
          profile_picture_url?: string;
        };
        await upsertConnectionRecord({
          platform: "instagram",
          projectId,
          externalAccountId: creds.instagramAccountId,
          handle: acc?.username ? `@${acc.username}` : acc?.name || creds.instagramAccountId,
          username: acc?.username || "",
          name: acc?.name || acc?.username || "Instagram Account",
          displayName: acc?.name || acc?.username || "Instagram Account",
          avatar: acc?.profile_picture_url || "",
          accessToken: creds.instagramToken,
          modeLabel: "Project Credentials",
          stats: {
            followers: Number(acc?.followers_count || 0),
            mediaCount: Number(acc?.media_count || (igInfo as { mediaCount?: number }).mediaCount || 0),
          },
        });
      }
    }

    if (creds.youtubeToken || (creds.youtubeRefreshToken && creds.youtubeClientId && creds.youtubeClientSecret) || (creds.youtubeApiKey && creds.youtubeChannelId)) {
      const ytLookupId = creds.youtubeChannelId || `yt-${projectId || "default"}`;
      const existsYt = await SocialConnection.exists({
        platform: "youtube",
        isDeleted: false,
        ...(projectId ? { projectId } : { externalAccountId: ytLookupId }),
      });
      if (!existsYt) {
        const ytInfo = await youtubeService
          .fetchVideos(creds, 1)
          .catch(() => ({ channel: { id: ytLookupId, snippet: { title: "YouTube Channel" } } }));
        const ch = ytInfo.channel as {
          id?: string;
          snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
          statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
        } | null;
        const resolvedId = str(ch?.id || ytLookupId);
        await upsertConnectionRecord({
          platform: "youtube",
          projectId,
          externalAccountId: resolvedId,
          handle: ch?.snippet?.customUrl || ch?.snippet?.title || resolvedId,
          name: ch?.snippet?.title || "YouTube Channel",
          displayName: ch?.snippet?.title || "YouTube Channel",
          avatar: ch?.snippet?.thumbnails?.default?.url || "",
          accessToken: creds.youtubeToken || "",
          refreshToken: creds.youtubeRefreshToken || "",
          modeLabel: "Project Credentials",
          stats: {
            subscribers: Number(ch?.statistics?.subscriberCount || 0),
            views: Number(ch?.statistics?.viewCount || 0),
            videos: Number(ch?.statistics?.videoCount || 0),
          },
        });
      }
    }

    const queryFilter: Filter = {
      isDeleted: false,
      ...(projectId ? { $or: [{ projectId }, { projectId: "" }] } : {}),
      ...(filterPlatform && filterPlatform !== "all" ? { platform: filterPlatform } : {}),
    };
    const connections = await SocialConnection.find(queryFilter).sort({ createdAt: -1 }).lean();
    return { connections };
  }

  return { connections: [] };
};

export const disconnectConnection = async (identifier: string) => {
  const conn = await SocialConnection.findOne({ ...identifierFilter(identifier), isDeleted: false });
  if (!conn) throw AppError.notFound("Social connection not found");
  conn.isDeleted = true;
  conn.isActive = false;
  await conn.save();
  return { deleted: true, id: conn.id };
};

export const generateAiContent = async (body: {
  platform?: string;
  contentType?: string;
  prompt?: string;
  tone?: string;
}) => {
  const platform = str(body.platform).toLowerCase() || "facebook";
  const contentType = str(body.contentType).toLowerCase() || "post";
  const prompt = str(body.prompt);
  const tone = str(body.tone) || "Professional & Crisp";
  if (!prompt) throw AppError.badRequest("Prompt is required to generate content");

  const cleanTopic = prompt.replace(/\s+/g, " ").trim();
  const title = cleanTopic.length > 64 ? `${cleanTopic.slice(0, 61)}...` : cleanTopic;
  const caption =
    platform === "youtube"
      ? `${cleanTopic}\n\nWatch till the end for practical highlights and takeaways. Drop your thoughts in the comments!`
      : `${cleanTopic}\n\nCrafted in a ${tone.toLowerCase()} voice for ${platform} (${contentType}). Save & share if this helps!`;
  const keywords = cleanTopic
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 4)
    .map((w) => `#${w}`);
  const hashtags = Array.from(new Set([`#${platform}`, `#${contentType}`, ...keywords]));

  return { title, caption, hashtags };
};

const CREDENTIAL_FIELD_MAP: Record<string, string> = {
  youtubeClientId: "YOUTUBE_CLIENT_ID",
  youtubeClientSecret: "YOUTUBE_CLIENT_SECRET",
  youtubeRedirectUri: "YOUTUBE_REDIRECT_URI",
  youtubeApiKey: "YOUTUBE_API_KEY",
  youtubeChannelId: "YOUTUBE_CHANNEL_ID",
  youtubeAccessToken: "YOUTUBE_ACCESS_TOKEN",
  youtubeRefreshToken: "YOUTUBE_REFRESH_TOKEN",
  metaAppId: "META_APP_ID",
  metaAppSecret: "META_APP_SECRET",
  metaConfigId: "META_CONFIG_ID",
  metaGraphVersion: "META_GRAPH_VERSION",
  facebookPageId: "FACEBOOK_PAGE_ID",
  facebookPageAccessToken: "FACEBOOK_PAGE_ACCESS_TOKEN",
  instagramBusinessAccountId: "INSTAGRAM_BUSINESS_ACCOUNT_ID",
  instagramAccessToken: "INSTAGRAM_ACCESS_TOKEN",
};

export const saveCredentials = async (
  body: Record<string, string | undefined>,
  overrides: CredentialOverrides = {}
) => {
  const targetProjectId = str(body.projectId || overrides.projectId) || undefined;
  const updates: Record<string, string> = {};

  for (const [inputKey, val] of Object.entries(body)) {
    if (inputKey === "projectId" || inputKey === "platform") continue;
    const cleanVal = str(val);
    if (!cleanVal) continue;
    const mapped = CREDENTIAL_FIELD_MAP[inputKey];
    if (mapped) {
      updates[mapped] = cleanVal;
    } else if (/^[A-Z][A-Z0-9_]+$/.test(inputKey)) {
      updates[inputKey] = cleanVal;
    }
  }

  if (Object.keys(updates).length === 0) {
    throw AppError.badRequest("Provide at least one OAuth credential field to save");
  }

  const savedProjectId = await upsertProjectSpecs(
    targetProjectId,
    updates,
    "Social Media OAuth Workspace"
  );
  cache.invalidate("social_posts");

  const nextOverrides = { ...overrides, projectId: savedProjectId || targetProjectId };
  const [status, connectionsRes] = await Promise.all([
    getStatus(nextOverrides),
    getConnections("all", nextOverrides).catch(() => ({ connections: [] })),
  ]);

  return {
    savedProjectId: savedProjectId || targetProjectId,
    ...status,
    connections: connectionsRes.connections,
  };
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
  const [status, feed, analytics, connectionsRes, queueStats] = await Promise.all([
    getStatus(overrides),
    getFeed("all", overrides),
    getAnalytics({}, overrides),
    getConnections("all", overrides).catch(() => ({ connections: [] })),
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
    connections: connectionsRes.connections,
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

  const isDraft = str(body.status).toLowerCase() === "draft";
  const isAutoApproved = !isDraft && !requireApproval && publishNow;
  const initialApproval = isAutoApproved ? "approved" : "pending";
  const initialStatus = isDraft
    ? "draft"
    : isAutoApproved
    ? "publishing"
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
    connectionId: str(body.connectionId || overrides.connectionId),
    clientProfile: str(body.clientProfile),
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
    return publishSocialPost(post.id, {
      ...overrides,
      connectionId: overrides.connectionId || str(body.connectionId) || undefined,
    });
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
    connectionId: overrides.connectionId || post.connectionId || undefined,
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
