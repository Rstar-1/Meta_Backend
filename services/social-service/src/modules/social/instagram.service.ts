import { HTTP_STATUS } from "../../../../../shared/constants";
import { AppError, logger, str } from "../../../../../shared/utils";
import type { SocialCredentials, SocialFeedItem, SocialMetricsSummary } from "./social.types";

const META_GRAPH_BASE = "https://graph.facebook.com";
const META_DIALOG_BASE = "https://www.facebook.com";
const IG_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement",
].join(",");

const parseNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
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

const graphVersion = (creds: SocialCredentials): string => str(creds.metaGraphVersion) || "v27.0";

const buildFormBody = (body?: Record<string, unknown>): URLSearchParams | undefined => {
  if (!body) return undefined;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  }
  return params;
};

const igRequest = async <T = unknown>(
  path: string,
  creds: SocialCredentials,
  options: { method?: string; query?: Record<string, string | undefined>; body?: Record<string, unknown> } = {}
): Promise<T> => {
  const version = graphVersion(creds);
  const url = new URL(`${META_GRAPH_BASE}/${version}${path.startsWith("/") ? path : `/${path}`}`);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, v);
    }
  }

  const formBody = buildFormBody(options.body);
  const res = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(formBody ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(formBody ? { body: formBody.toString() } : {}),
    signal: AbortSignal.timeout(20000),
  });

  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as {
      error?: { message?: string };
      message?: string;
    };
    const msg = errObj.error?.message || errObj.message || `Instagram Graph API error (${res.status})`;
    logger.error(`[INSTAGRAM API ERROR] ${path} -> ${res.status}: ${msg}`);
    throw new AppError(msg, res.status === 401 ? 502 : res.status);
  }

  return parsed as T;
};

export const getInstagramOAuthUrl = (
  creds: SocialCredentials,
  state = "instagram",
  redirectUriOverride?: string
): string => {
  const appId = str(creds.metaAppId);
  const redirectUri = str(redirectUriOverride || creds.instagramRedirectUri || creds.metaRedirectUri);
  if (!appId || !redirectUri) {
    throw AppError.badRequest("META_APP_ID and INSTAGRAM_REDIRECT_URI are required for Instagram OAuth");
  }
  const url = new URL(`${META_DIALOG_BASE}/${graphVersion(creds)}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", IG_SCOPES);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("display", "popup");
  url.searchParams.set("state", state);
  return url.toString();
};

export const exchangeInstagramCode = async (
  code: string,
  creds: SocialCredentials,
  redirectUriOverride?: string
) => {
  const appId = str(creds.metaAppId);
  const appSecret = str(creds.metaAppSecret);
  const redirectUri = str(redirectUriOverride || creds.instagramRedirectUri || creds.metaRedirectUri);
  if (!appId || !appSecret || !redirectUri) {
    throw AppError.badRequest("META_APP_ID, META_APP_SECRET, and INSTAGRAM_REDIRECT_URI are required");
  }

  const shortData = await igRequest<{ access_token: string; expires_in?: number }>("/oauth/access_token", creds, {
    query: {
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code: str(code),
    },
  });

  let tokenData = shortData;
  try {
    const longData = await igRequest<{ access_token?: string; expires_in?: number }>("/oauth/access_token", creds, {
      query: {
        grant_type: "fb_exchange_token",
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortData.access_token,
      },
    });
    if (str(longData.access_token)) {
      tokenData = { ...shortData, ...longData, access_token: str(longData.access_token) };
    }
  } catch {
    /* keep short-lived token if long-lived exchange is unavailable */
  }

  let accounts: Array<{
    id: string;
    name?: string;
    access_token?: string;
    instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
  }> = [];
  try {
    const res = await igRequest<{ data?: typeof accounts }>("/me/accounts", creds, {
      query: {
        access_token: tokenData.access_token,
        fields: "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}",
      },
    });
    accounts = Array.isArray(res.data) ? res.data : [];
  } catch {
    /* ignore if no pages/ig linked yet */
  }

  return { ...tokenData, accounts };
};

const assertPublicMediaUrl = (rawUrl: string): void => {
  const clean = str(rawUrl);
  if (/^(blob:|data:)/i.test(clean)) {
    throw AppError.badRequest("Instagram requires a public image/video URL (blob: and base64 URLs are not supported)");
  }
  try {
    const parsed = new URL(clean);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      throw AppError.badRequest("Instagram cannot fetch media from localhost; use a public HTTPS image/video URL");
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.badRequest("Instagram mediaUrl must be a valid public URL");
  }
};

const waitForContainer = async (containerId: string, token: string, creds: SocialCredentials): Promise<void> => {
  for (let i = 0; i < 8; i++) {
    const status = await igRequest<{ status_code?: string; status?: string }>(
      `/${encodeURIComponent(containerId)}`,
      creds,
      { query: { access_token: token, fields: "status_code,status" } }
    ).catch(() => ({ status_code: undefined, status: undefined }));

    if (!status.status_code || status.status_code === "FINISHED" || status.status_code === "PUBLISHED") {
      return;
    }
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new AppError(
        `Instagram media container failed (${status.status || status.status_code})`,
        HTTP_STATUS.BAD_REQUEST
      );
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
};

export interface InstagramPublishInput {
  contentType: string;
  caption: string;
  mediaUrl?: string;
  mediaUrls?: string[];
}

/** Publishes images, Reels, or carousels via Instagram Graph API 2-step container flow. */
export const publishMedia = async (input: InstagramPublishInput, creds: SocialCredentials) => {
  const igUserId = str(creds.instagramAccountId);
  const token = str(creds.instagramToken);
  if (!igUserId || !token) {
    throw new AppError(
      "INSTAGRAM_BUSINESS_ACCOUNT_ID and INSTAGRAM_ACCESS_TOKEN are required to publish on Instagram",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const type = str(input.contentType).toLowerCase();
  const caption = str(input.caption);
  const items = Array.isArray(input.mediaUrls) && input.mediaUrls.length
    ? input.mediaUrls.map((u) => str(u)).filter(Boolean)
    : str(input.mediaUrl)
    ? [str(input.mediaUrl)]
    : [];

  const primaryMedia = items[0];
  if (!primaryMedia) {
    throw AppError.badRequest("At least one public mediaUrl is required to publish on Instagram");
  }
  items.forEach(assertPublicMediaUrl);

  let creationId = "";
  if (type === "carousel" || items.length > 1) {
    const childIds: string[] = [];
    for (const itemUrl of items.slice(0, 10)) {
      const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(itemUrl);
      const child = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media`, creds, {
        method: "POST",
        body: {
          is_carousel_item: true,
          ...(isVideo ? { media_type: "VIDEO", video_url: itemUrl } : { image_url: itemUrl }),
          access_token: token,
        },
      });
      await waitForContainer(child.id, token, creds);
      childIds.push(child.id);
    }

    const parent = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media`, creds, {
      method: "POST",
      body: {
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption,
        access_token: token,
      },
    });
    await waitForContainer(parent.id, token, creds);
    creationId = parent.id;
  } else if (type === "story") {
    const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(primaryMedia);
    const container = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media`, creds, {
      method: "POST",
      body: {
        media_type: "STORIES",
        ...(isVideo ? { video_url: primaryMedia } : { image_url: primaryMedia }),
        access_token: token,
      },
    });
    await waitForContainer(container.id, token, creds);
    creationId = container.id;
  } else if (type === "reel" || type === "video") {
    const container = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media`, creds, {
      method: "POST",
      body: {
        media_type: "REELS",
        video_url: items[0],
        caption,
        share_to_feed: true,
        access_token: token,
      },
    });
    await waitForContainer(container.id, token, creds);
    creationId = container.id;
  } else {
    const container = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media`, creds, {
      method: "POST",
      body: {
        image_url: items[0],
        caption,
        access_token: token,
      },
    });
    await waitForContainer(container.id, token, creds);
    creationId = container.id;
  }

  const published = await igRequest<{ id: string }>(`/${encodeURIComponent(igUserId)}/media_publish`, creds, {
    method: "POST",
    body: { creation_id: creationId, access_token: token },
  });

  return {
    externalId: published.id,
    externalUrl: `https://www.instagram.com/p/${published.id}/`,
    raw: published,
  };
};

interface IgMediaResponse {
  data?: Array<{
    id: string;
    caption?: string;
    media_type?: string;
    media_url?: string;
    thumbnail_url?: string;
    permalink?: string;
    timestamp?: string;
    like_count?: number;
    comments_count?: number;
  }>;
}

export const fetchMedia = async (creds: SocialCredentials, limit = 25) => {
  const igUserId = str(creds.instagramAccountId);
  const token = str(creds.instagramToken);
  if (!igUserId || !token) {
    throw new AppError(
      "INSTAGRAM_BUSINESS_ACCOUNT_ID and INSTAGRAM_ACCESS_TOKEN are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const res = await igRequest<IgMediaResponse>(`/${encodeURIComponent(igUserId)}/media`, creds, {
    query: {
      access_token: token,
      limit: String(Math.min(Math.max(limit, 1), 50)),
      fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
    },
  });

  const media: SocialFeedItem[] = (res.data ?? []).map((m) => {
    const likes = parseNum(m.like_count);
    const comments = parseNum(m.comments_count);
    const rawType = str(m.media_type).toUpperCase();
    const contentType =
      rawType === "VIDEO" || rawType === "REELS"
        ? "reel"
        : rawType === "CAROUSEL_ALBUM"
        ? "carousel"
        : "image";
    return {
      id: m.id,
      platform: "instagram",
      contentType,
      title: (m.caption || "").split("\n")[0]?.slice(0, 72) || `Instagram ${contentType}`,
      caption: m.caption || "",
      mediaUrl: m.thumbnail_url || m.media_url || "",
      permalink: m.permalink || `https://www.instagram.com/`,
      publishedAt: m.timestamp || new Date().toISOString(),
      metrics: {
        views: 0,
        likes,
        comments,
        shares: 0,
        reach: 0,
        impressions: 0,
        engagement: likes + comments,
      },
    };
  });

  return { configured: true, media };
};

interface IgProfileResponse {
  id: string;
  username?: string;
  name?: string;
  followers_count?: number;
  media_count?: number;
  profile_picture_url?: string;
}

interface IgInsightsRes {
  data?: Array<{
    name: string;
    total_value?: { value?: number };
    values?: Array<{ value?: number; end_time?: string }>;
  }>;
}

export const fetchInsights = async (creds: SocialCredentials) => {
  const igUserId = str(creds.instagramAccountId);
  const token = str(creds.instagramToken);
  if (!igUserId || !token) {
    throw new AppError(
      "INSTAGRAM_BUSINESS_ACCOUNT_ID and INSTAGRAM_ACCESS_TOKEN are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const [{ media }, profile] = await Promise.all([
    fetchMedia(creds, 25),
    igRequest<IgProfileResponse>(`/${encodeURIComponent(igUserId)}`, creds, {
      query: {
        access_token: token,
        fields: "id,username,name,followers_count,media_count,profile_picture_url",
      },
    }).catch(() => ({ id: igUserId })),
  ]);

  const metrics = media.reduce((acc, item) => {
    acc.likes += item.metrics.likes;
    acc.comments += item.metrics.comments;
    acc.engagement += item.metrics.engagement;
    return acc;
  }, emptyMetrics());

  const notices: string[] = [];
  const readMetricVal = (metric: NonNullable<IgInsightsRes["data"]>[number]): number => {
    if (typeof metric.total_value?.value === "number") return metric.total_value.value;
    const latest = metric.values?.[metric.values.length - 1]?.value;
    return typeof latest === "number" ? latest : 0;
  };

  try {
    const reachRes = await igRequest<IgInsightsRes>(`/${encodeURIComponent(igUserId)}/insights`, creds, {
      query: {
        access_token: token,
        metric: "reach",
        period: "day",
      },
    });
    for (const metric of reachRes.data ?? []) {
      const numVal = readMetricVal(metric);
      if (metric.name === "reach") metrics.reach = Math.max(metrics.reach, numVal);
      if (metric.name === "impressions") metrics.impressions = Math.max(metrics.impressions, numVal);
    }
  } catch (err) {
    notices.push(err instanceof Error ? err.message : "Reach insight unavailable");
  }

  try {
    const totalsRes = await igRequest<IgInsightsRes>(`/${encodeURIComponent(igUserId)}/insights`, creds, {
      query: {
        access_token: token,
        metric: "views,total_interactions",
        metric_type: "total_value",
        period: "day",
      },
    });
    for (const metric of totalsRes.data ?? []) {
      const numVal = readMetricVal(metric);
      if (metric.name === "views") {
        metrics.views = Math.max(metrics.views, numVal);
        metrics.impressions = Math.max(metrics.impressions, numVal);
      }
      if (metric.name === "total_interactions") {
        metrics.engagement = Math.max(metrics.engagement, numVal);
      }
    }
  } catch (err) {
    notices.push(err instanceof Error ? err.message : "Views/interactions insight unavailable");
  }

  return {
    platform: "instagram" as const,
    configured: true,
    account: profile,
    metrics,
    mediaCount: media.length,
    insightsNotice: notices.length ? notices.join(" | ") : undefined,
  };
};
