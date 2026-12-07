import { HTTP_STATUS } from "../../../../../shared/constants";
import { AppError, logger, str } from "../../../../../shared/utils";
import type { SocialCredentials, SocialFeedItem, SocialMetricsSummary } from "./social.types";

const META_GRAPH_BASE = "https://graph.facebook.com";
const META_DIALOG_BASE = "https://www.facebook.com";
const FB_SCOPES = ["pages_manage_posts", "pages_read_engagement", "pages_show_list", "read_insights"].join(",");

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

const graphVersion = (creds: SocialCredentials): string => str(creds.metaGraphVersion) || "v22.0";

const graphRequest = async <T = unknown>(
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

  const res = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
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
    const msg = errObj.error?.message || errObj.message || `Meta Graph API error (${res.status})`;
    logger.error(`[FACEBOOK API ERROR] ${path} -> ${res.status}: ${msg}`);
    throw new AppError(msg, res.status);
  }

  return parsed as T;
};

export const getFacebookOAuthUrl = (creds: SocialCredentials, state = "facebook"): string => {
  const appId = str(creds.metaAppId);
  const redirectUri = str(creds.metaRedirectUri);
  if (!appId || !redirectUri) {
    throw AppError.badRequest("META_APP_ID and META_REDIRECT_URI are required for Meta OAuth");
  }
  const url = new URL(`${META_DIALOG_BASE}/${graphVersion(creds)}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", FB_SCOPES);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
};

export const exchangeFacebookCode = async (
  code: string,
  creds: SocialCredentials,
  redirectUriOverride?: string
) => {
  const appId = str(creds.metaAppId);
  const appSecret = str(creds.metaAppSecret);
  const redirectUri = str(redirectUriOverride || creds.metaRedirectUri);
  if (!appId || !appSecret || !redirectUri) {
    throw AppError.badRequest("META_APP_ID, META_APP_SECRET, and META_REDIRECT_URI are required");
  }

  const tokenData = await graphRequest<{ access_token: string; token_type?: string; expires_in?: number }>(
    "/oauth/access_token",
    creds,
    {
      query: {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code: str(code),
      },
    }
  );

  let pages: Array<{ id: string; name: string; access_token?: string }> = [];
  try {
    const accounts = await graphRequest<{ data?: Array<{ id: string; name: string; access_token?: string }> }>(
      "/me/accounts",
      creds,
      { query: { access_token: tokenData.access_token } }
    );
    pages = Array.isArray(accounts.data) ? accounts.data : [];
  } catch {
    /* ignore if user has no page list permission yet */
  }

  return { ...tokenData, pages };
};

export interface FacebookPublishInput {
  contentType: string;
  message: string;
  mediaUrl?: string;
  link?: string;
}

/** Publishes Facebook Page feed posts, photos, videos, or Reels via Meta Graph API. */
export const publishPageContent = async (input: FacebookPublishInput, creds: SocialCredentials) => {
  const pageId = str(creds.facebookPageId);
  const token = str(creds.facebookToken);
  if (!pageId || !token) {
    throw new AppError(
      "FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN are required to publish on Facebook",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const type = str(input.contentType).toLowerCase();
  const message = str(input.message);
  const mediaUrl = str(input.mediaUrl);

  let result: { id?: string; post_id?: string };
  if ((type === "video" || type === "reel") && mediaUrl) {
    result = await graphRequest<{ id?: string }>(`/${encodeURIComponent(pageId)}/videos`, creds, {
      method: "POST",
      body: {
        file_url: mediaUrl,
        description: message,
        access_token: token,
      },
    });
  } else if ((type === "photo" || type === "image") && mediaUrl) {
    result = await graphRequest<{ id?: string; post_id?: string }>(
      `/${encodeURIComponent(pageId)}/photos`,
      creds,
      {
        method: "POST",
        body: {
          url: mediaUrl,
          caption: message,
          access_token: token,
        },
      }
    );
  } else {
    if (!message && !mediaUrl) {
      throw AppError.badRequest("Facebook Page post requires a message/caption or mediaUrl");
    }
    result = await graphRequest<{ id?: string }>(`/${encodeURIComponent(pageId)}/feed`, creds, {
      method: "POST",
      body: {
        message,
        ...(mediaUrl ? { link: mediaUrl } : {}),
        ...(input.link ? { link: input.link } : {}),
        access_token: token,
      },
    });
  }

  const externalId = result.post_id || result.id || "";
  return {
    externalId,
    externalUrl: externalId ? `https://www.facebook.com/${externalId}` : `https://www.facebook.com/${pageId}`,
    raw: result,
  };
};

interface FbPostsResponse {
  data?: Array<{
    id: string;
    message?: string;
    created_time?: string;
    full_picture?: string;
    permalink_url?: string;
    shares?: { count?: number };
    likes?: { summary?: { total_count?: number } };
    comments?: {
      summary?: { total_count?: number };
      data?: Array<{ id: string; message?: string; created_time?: string; from?: { name?: string } }>;
    };
  }>;
}

export const fetchPosts = async (creds: SocialCredentials, limit = 25) => {
  const pageId = str(creds.facebookPageId);
  const token = str(creds.facebookToken);
  if (!pageId || !token) {
    throw new AppError(
      "FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const res = await graphRequest<FbPostsResponse>(`/${encodeURIComponent(pageId)}/posts`, creds, {
    query: {
      access_token: token,
      limit: String(Math.min(Math.max(limit, 1), 50)),
      fields:
        "id,message,created_time,full_picture,permalink_url,shares,likes.summary(true),comments.summary(true),comments.limit(5){id,from,message,created_time}",
    },
  });

  const posts: SocialFeedItem[] = (res.data ?? []).map((p) => {
    const likes = parseNum(p.likes?.summary?.total_count);
    const comments = parseNum(p.comments?.summary?.total_count);
    const shares = parseNum(p.shares?.count);
    const engagement = likes + comments + shares;
    return {
      id: p.id,
      platform: "facebook",
      contentType: p.full_picture ? "photo" : "post",
      title: (p.message || "").split("\n")[0]?.slice(0, 72) || `Facebook Post ${p.id}`,
      caption: p.message || "",
      mediaUrl: p.full_picture || "",
      permalink: p.permalink_url || `https://www.facebook.com/${p.id}`,
      publishedAt: p.created_time || new Date().toISOString(),
      metrics: {
        views: 0,
        likes,
        comments,
        shares,
        reach: 0,
        impressions: 0,
        engagement,
      },
      recentComments: (p.comments?.data ?? []).map((c) => ({
        id: c.id,
        author: c.from?.name || "Facebook User",
        message: c.message || "",
        createdAt: c.created_time || "",
      })),
    };
  });

  return { configured: true, posts };
};

interface FbPageInfo {
  id: string;
  name?: string;
  fan_count?: number;
  followers_count?: number;
}

interface FbInsightsRes {
  data?: Array<{
    name: string;
    values?: Array<{ value?: number | Record<string, number>; end_time?: string }>;
  }>;
}

export const fetchInsights = async (creds: SocialCredentials) => {
  const pageId = str(creds.facebookPageId);
  const token = str(creds.facebookToken);
  if (!pageId || !token) {
    throw new AppError(
      "FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const [{ posts }, pageInfo] = await Promise.all([
    fetchPosts(creds, 25),
    graphRequest<FbPageInfo>(`/${encodeURIComponent(pageId)}`, creds, {
      query: { access_token: token, fields: "id,name,fan_count,followers_count" },
    }).catch(() => ({ id: pageId })),
  ]);

  const metrics = posts.reduce((acc, p) => {
    acc.likes += p.metrics.likes;
    acc.comments += p.metrics.comments;
    acc.shares += p.metrics.shares;
    acc.engagement += p.metrics.engagement;
    return acc;
  }, emptyMetrics());

  let insightsNotice = "";
  try {
    const ins = await graphRequest<FbInsightsRes>(`/${encodeURIComponent(pageId)}/insights`, creds, {
      query: {
        access_token: token,
        metric: "page_impressions,page_impressions_unique,page_post_engagements,page_views_total",
        period: "day",
      },
    });
    for (const metric of ins.data ?? []) {
      const latest = metric.values?.[metric.values.length - 1]?.value;
      const numVal = typeof latest === "number" ? latest : 0;
      if (metric.name === "page_impressions") metrics.impressions = Math.max(metrics.impressions, numVal);
      if (metric.name === "page_impressions_unique") metrics.reach = Math.max(metrics.reach, numVal);
      if (metric.name === "page_post_engagements") metrics.engagement = Math.max(metrics.engagement, numVal);
      if (metric.name === "page_views_total") metrics.views = Math.max(metrics.views, numVal);
    }
  } catch (err) {
    insightsNotice = err instanceof Error ? err.message : "Page insights unavailable for token scope";
  }

  return {
    platform: "facebook" as const,
    configured: true,
    page: pageInfo,
    metrics,
    postsCount: posts.length,
    insightsNotice: insightsNotice || undefined,
  };
};
