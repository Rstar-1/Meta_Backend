import { HTTP_STATUS } from "../../../../../shared/constants";
import { AppError, logger, str } from "../../../../../shared/utils";
import type { SocialCredentials, SocialFeedItem, SocialMetricsSummary } from "./social.types";

const YOUTUBE_DATA_BASE = "https://www.googleapis.com/youtube/v3";
const YOUTUBE_UPLOAD_BASE = "https://www.googleapis.com/upload/youtube/v3";
const YOUTUBE_ANALYTICS_BASE = "https://youtubeanalytics.googleapis.com/v2";
const GOOGLE_OAUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
].join(" ");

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

const googleJsonRequest = async <T = unknown>(
  urlStr: string,
  options: { method?: string; token?: string; body?: BodyInit; headers?: Record<string, string> } = {}
): Promise<T> => {
  const res = await fetch(urlStr, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    },
    ...(options.body !== undefined ? { body: options.body } : {}),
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
    const err = (parsed && typeof parsed === "object" ? parsed : {}) as {
      error?: { message?: string } | string;
      error_description?: string;
      message?: string;
    };
    const parsedErr = err as {
      error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> } | string;
      error_description?: string;
      message?: string;
    };
    const reason =
      typeof parsedErr.error === "object" ? parsedErr.error?.errors?.[0]?.reason : undefined;
    const rawMsg =
      (typeof parsedErr.error === "object" ? parsedErr.error?.message : parsedErr.error) ||
      parsedErr.error_description ||
      parsedErr.message ||
      `YouTube API error (${res.status})`;
    const msg =
      reason === "youtubeSignupRequired"
        ? "This Google account does not have a YouTube channel yet. Create a channel on YouTube and reconnect YouTube OAuth."
        : res.status === 401 && rawMsg === "Unauthorized"
          ? "YouTube authorization failed (channel missing or token expired). Ensure a YouTube channel exists on this Google account and reconnect YouTube OAuth."
          : rawMsg;
    logger.error(`[YOUTUBE API ERROR] ${urlStr} -> ${res.status}${reason ? ` (${reason})` : ""}: ${msg}`);
    const statusOut =
      reason === "youtubeSignupRequired"
        ? HTTP_STATUS.BAD_REQUEST
        : res.status === 401
          ? 502
          : res.status;
    const appErr = new AppError(msg, statusOut) as AppError & {
      upstreamStatus?: number;
      youtubeReason?: string;
    };
    appErr.upstreamStatus = res.status;
    if (reason) appErr.youtubeReason = reason;
    throw appErr;
  }

  return parsed as T;
};

export const getYoutubeOAuthUrl = (
  creds: SocialCredentials,
  state = "youtube",
  redirectUriOverride?: string
): string => {
  const clientId = str(creds.youtubeClientId);
  const redirectUri = str(redirectUriOverride || creds.youtubeRedirectUri);
  if (!clientId || !redirectUri) {
    throw AppError.badRequest("YOUTUBE_CLIENT_ID and YOUTUBE_REDIRECT_URI are required for Google OAuth 2.0");
  }
  const url = new URL(GOOGLE_OAUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("scope", YOUTUBE_SCOPES);
  url.searchParams.set("state", state);
  return url.toString();
};

export const exchangeYoutubeCode = async (code: string, creds: SocialCredentials, redirectUriOverride?: string) => {
  const clientId = str(creds.youtubeClientId);
  const clientSecret = str(creds.youtubeClientSecret);
  const redirectUri = str(redirectUriOverride || creds.youtubeRedirectUri);
  if (!clientId || !clientSecret || !redirectUri) {
    throw AppError.badRequest("YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REDIRECT_URI are required");
  }

  const form = new URLSearchParams({
    code: str(code),
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  return googleJsonRequest<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    token_type: string;
    scope?: string;
  }>(GOOGLE_TOKEN_URL, {
    method: "POST",
    body: form.toString(),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
};

export const refreshYoutubeAccessToken = async (creds: SocialCredentials): Promise<string> => {
  const refreshToken = str(creds.youtubeRefreshToken);
  const clientId = str(creds.youtubeClientId);
  const clientSecret = str(creds.youtubeClientSecret);
  if (!refreshToken || !clientId || !clientSecret) {
    throw new AppError(
      "YouTube access token missing and refresh credentials are not configured",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const form = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
  });

  const data = await googleJsonRequest<{ access_token: string }>(GOOGLE_TOKEN_URL, {
    method: "POST",
    body: form.toString(),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  return data.access_token;
};

const resolveYoutubeToken = async (creds: SocialCredentials): Promise<string> => {
  const token = str(creds.youtubeToken);
  if (token) return token;
  if (creds.youtubeRefreshToken && creds.youtubeClientId && creds.youtubeClientSecret) {
    return refreshYoutubeAccessToken(creds);
  }
  return "";
};

const withYoutubeTokenRetry = async <T>(
  creds: SocialCredentials,
  fn: (token: string) => Promise<T>
): Promise<T> => {
  const token = await resolveYoutubeToken(creds);
  try {
    return await fn(token);
  } catch (err) {
    const typedErr = err as AppError & { upstreamStatus?: number; youtubeReason?: string };
    const isUnauthorized =
      err instanceof AppError &&
      (typedErr.statusCode === 401 || typedErr.upstreamStatus === 401) &&
      typedErr.youtubeReason !== "youtubeSignupRequired";
    const canRefresh =
      isUnauthorized &&
      Boolean(str(creds.youtubeRefreshToken) && str(creds.youtubeClientId) && str(creds.youtubeClientSecret));
    if (!canRefresh) throw err;
    const freshToken = await refreshYoutubeAccessToken(creds);
    await creds.onYoutubeTokenRefreshed?.(freshToken);
    return fn(freshToken);
  }
};

const readMediaBinary = async (mediaUrl: string): Promise<{ buffer: Buffer; mimeType: string }> => {
  const raw = str(mediaUrl);
  if (!raw) throw AppError.badRequest("A video mediaUrl is required to publish on YouTube");

  const dataUriMatch = /^data:([^;]+);base64,(.+)$/i.exec(raw);
  if (dataUriMatch?.[1] && dataUriMatch?.[2]) {
    return { mimeType: dataUriMatch[1], buffer: Buffer.from(dataUriMatch[2], "base64") };
  }

  if (!/^https?:\/\//i.test(raw)) {
    throw AppError.badRequest("YouTube mediaUrl must be a valid http(s) URL or base64 data URI");
  }

  const res = await fetch(raw, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    throw new AppError(`Failed to download video from mediaUrl (${res.status})`, HTTP_STATUS.BAD_REQUEST);
  }
  const arrayBuf = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "video/mp4";
  return { buffer: Buffer.from(arrayBuf), mimeType };
};

export interface YoutubePublishInput {
  title: string;
  description?: string;
  mediaUrl: string;
  isShort?: boolean;
  privacyStatus?: "public" | "unlisted" | "private";
  tags?: string[];
}

const parseYoutubeUploadError = async (res: Response, label: string): Promise<never> => {
  const text = await res.text().catch(() => "");
  let parsed: {
    error?: { message?: string; errors?: Array<{ reason?: string }> } | string;
    message?: string;
  } = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      parsed = { message: text };
    }
  }
  const reason = typeof parsed.error === "object" ? parsed.error?.errors?.[0]?.reason : undefined;
  const rawMsg =
    (typeof parsed.error === "object" ? parsed.error?.message : parsed.error) ||
    parsed.message ||
    `YouTube upload error (${res.status})`;
  const msg =
    reason === "youtubeSignupRequired"
      ? "This Google account does not have a YouTube channel yet. Create a channel on YouTube and reconnect YouTube OAuth."
      : res.status === 401 && rawMsg === "Unauthorized"
        ? "YouTube authorization failed (channel missing or token expired). Ensure a YouTube channel exists on this Google account and reconnect YouTube OAuth."
        : rawMsg;
  logger.error(`[YOUTUBE UPLOAD ERROR] ${label} -> ${res.status}${reason ? ` (${reason})` : ""}: ${msg}`);
  const statusOut =
    reason === "youtubeSignupRequired"
      ? HTTP_STATUS.BAD_REQUEST
      : res.status === 401
        ? 502
        : res.status;
  const appErr = new AppError(msg, statusOut) as AppError & { upstreamStatus?: number; youtubeReason?: string };
  appErr.upstreamStatus = res.status;
  if (reason) appErr.youtubeReason = reason;
  throw appErr;
};

const uploadResumableVideo = async (
  activeToken: string,
  metadata: Record<string, unknown>,
  buffer: Buffer,
  mimeType: string
): Promise<{ id: string; snippet?: { title?: string } }> => {
  const initRes = await fetch(`${YOUTUBE_UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${activeToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(buffer.length),
      "X-Upload-Content-Type": mimeType,
    },
    body: JSON.stringify(metadata),
    signal: AbortSignal.timeout(30000),
  });
  if (!initRes.ok) {
    return parseYoutubeUploadError(initRes, "resumable-init");
  }
  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new AppError("YouTube resumable upload URL was not returned", 502);
  }
  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(buffer.length),
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(180000),
  });
  if (!uploadRes.ok) {
    return parseYoutubeUploadError(uploadRes, "resumable-put");
  }
  const text = await uploadRes.text();
  return (text ? JSON.parse(text) : {}) as { id: string; snippet?: { title?: string } };
};

/** Uploads Videos or Shorts via YouTube Data API v3 videos.insert (resumable for >4MB or longer uploads). */
export const publishVideoOrShort = async (input: YoutubePublishInput, creds: SocialCredentials) => {
  const token = await resolveYoutubeToken(creds);
  if (!token) {
    throw new AppError(
      "YOUTUBE_ACCESS_TOKEN (or OAuth refresh credentials) is required to publish on YouTube",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const { buffer, mimeType } = await readMediaBinary(input.mediaUrl);
  const rawTitle = str(input.title) || "Untitled Video";
  const rawDesc = str(input.description);
  const isShort = Boolean(input.isShort);
  const title = isShort && !/#shorts/i.test(`${rawTitle} ${rawDesc}`) ? `${rawTitle} #Shorts` : rawTitle;
  const description =
    isShort && !/#shorts/i.test(`${title} ${rawDesc}`) ? `${rawDesc}\n#Shorts`.trim() : rawDesc;

  const metadata = {
    snippet: {
      title: title.slice(0, 100),
      description,
      tags: Array.isArray(input.tags) ? input.tags : [],
      categoryId: "22",
    },
    status: {
      privacyStatus: input.privacyStatus || "public",
      selfDeclaredMadeForKids: false,
    },
  };

  const created = await withYoutubeTokenRetry(creds, (activeToken) =>
    uploadResumableVideo(activeToken, metadata, buffer, mimeType)
  );

  return {
    externalId: created.id,
    externalUrl: isShort
      ? `https://www.youtube.com/shorts/${created.id}`
      : `https://www.youtube.com/watch?v=${created.id}`,
    raw: created,
  };
};

interface YoutubeChannelResponse {
  items?: Array<{
    id: string;
    snippet?: { title?: string; thumbnails?: { default?: { url?: string } } };
    statistics?: { viewCount?: string; subscriberCount?: string; videoCount?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
}

interface YoutubePlaylistItemsResponse {
  items?: Array<{ contentDetails?: { videoId?: string } }>;
}

interface YoutubeVideosResponse {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
    };
    statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
    contentDetails?: { duration?: string };
  }>;
}

export const fetchVideos = async (creds: SocialCredentials, maxResults = 25) => {
  const token = await resolveYoutubeToken(creds);
  const apiKey = str(creds.youtubeApiKey);
  const channelId = str(creds.youtubeChannelId);

  if (!token && !(apiKey && channelId)) {
    throw new AppError(
      "YouTube credentials not configured. Add YOUTUBE_ACCESS_TOKEN or YOUTUBE_CHANNEL_ID + YOUTUBE_API_KEY.",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const channelUrl = new URL(`${YOUTUBE_DATA_BASE}/channels`);
  channelUrl.searchParams.set("part", "snippet,statistics,contentDetails");
  if (channelId) {
    channelUrl.searchParams.set("id", channelId);
  } else {
    channelUrl.searchParams.set("mine", "true");
  }
  if (!token && apiKey) channelUrl.searchParams.set("key", apiKey);

  const channelRes = await withYoutubeTokenRetry(creds, (activeToken) =>
    googleJsonRequest<YoutubeChannelResponse>(channelUrl.toString(), {
      token: activeToken || undefined,
    })
  );
  const channel = channelRes.items?.[0];
  if (!channel) {
    return { configured: true, channel: null, videos: [] as SocialFeedItem[] };
  }

  const uploadsId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsId) {
    return { configured: true, channel, videos: [] as SocialFeedItem[] };
  }

  const playlistUrl = new URL(`${YOUTUBE_DATA_BASE}/playlistItems`);
  playlistUrl.searchParams.set("part", "contentDetails");
  playlistUrl.searchParams.set("playlistId", uploadsId);
  playlistUrl.searchParams.set("maxResults", String(Math.min(Math.max(maxResults, 1), 50)));
  if (!token && apiKey) playlistUrl.searchParams.set("key", apiKey);

  const playlistRes = await googleJsonRequest<YoutubePlaylistItemsResponse>(playlistUrl.toString(), {
    token: token || undefined,
  });
  const videoIds = (playlistRes.items ?? [])
    .map((item) => item.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) {
    return { configured: true, channel, videos: [] as SocialFeedItem[] };
  }

  const videosUrl = new URL(`${YOUTUBE_DATA_BASE}/videos`);
  videosUrl.searchParams.set("part", "snippet,statistics,contentDetails");
  videosUrl.searchParams.set("id", videoIds.join(","));
  if (!token && apiKey) videosUrl.searchParams.set("key", apiKey);

  const videosRes = await googleJsonRequest<YoutubeVideosResponse>(videosUrl.toString(), {
    token: token || undefined,
  });

  const videos: SocialFeedItem[] = (videosRes.items ?? []).map((v) => {
    const views = parseNum(v.statistics?.viewCount);
    const likes = parseNum(v.statistics?.likeCount);
    const comments = parseNum(v.statistics?.commentCount);
    const title = v.snippet?.title || "Untitled Video";
    const description = v.snippet?.description || "";
    const isShort = /#shorts/i.test(`${title} ${description}`);
    return {
      id: v.id,
      platform: "youtube",
      contentType: isShort ? "short" : "video",
      title,
      caption: description,
      mediaUrl:
        v.snippet?.thumbnails?.high?.url ||
        v.snippet?.thumbnails?.medium?.url ||
        v.snippet?.thumbnails?.default?.url ||
        "",
      permalink: isShort ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
      publishedAt: v.snippet?.publishedAt || new Date().toISOString(),
      metrics: {
        views,
        likes,
        comments,
        shares: 0,
        reach: views,
        impressions: views,
        engagement: likes + comments,
      },
    };
  });

  return { configured: true, channel, videos };
};

interface YoutubeAnalyticsResponse {
  columnHeaders?: Array<{ name: string }>;
  rows?: Array<Array<string | number>>;
}

export const fetchAnalytics = async (
  creds: SocialCredentials,
  range: { startDate?: string; endDate?: string } = {}
) => {
  const { channel, videos } = await fetchVideos(creds, 25);
  const token = await resolveYoutubeToken(creds);

  const endDate = range.endDate || new Date().toISOString().slice(0, 10);
  const startDate =
    range.startDate || new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const totals = videos.reduce((acc, v) => {
    acc.views += v.metrics.views;
    acc.likes += v.metrics.likes;
    acc.comments += v.metrics.comments;
    acc.shares += v.metrics.shares;
    acc.reach += v.metrics.reach;
    acc.impressions += v.metrics.impressions;
    acc.engagement += v.metrics.engagement;
    return acc;
  }, emptyMetrics());

  const channelViews = parseNum(channel?.statistics?.viewCount);
  if (channelViews > totals.views) {
    totals.views = channelViews;
    totals.impressions = channelViews;
    totals.reach = channelViews;
  }

  let daily: Array<{ date: string; views: number; likes: number; comments: number; shares: number }> = [];
  let analyticsApiSupported = false;
  let analyticsNotice = "";

  if (token) {
    try {
      const reportUrl = new URL(`${YOUTUBE_ANALYTICS_BASE}/reports`);
      reportUrl.searchParams.set("ids", "channel==MINE");
      reportUrl.searchParams.set("startDate", startDate);
      reportUrl.searchParams.set("endDate", endDate);
      reportUrl.searchParams.set("metrics", "views,likes,comments,shares");
      reportUrl.searchParams.set("dimensions", "day");
      reportUrl.searchParams.set("sort", "day");

      const report = await googleJsonRequest<YoutubeAnalyticsResponse>(reportUrl.toString(), { token });
      const rows = Array.isArray(report.rows) ? report.rows : [];
      analyticsApiSupported = true;

      daily = rows.map((row) => ({
        date: String(row[0] ?? ""),
        views: parseNum(row[1]),
        likes: parseNum(row[2]),
        comments: parseNum(row[3]),
        shares: parseNum(row[4]),
      }));

      if (daily.length > 0) {
        const rangeShares = daily.reduce((s, d) => s + d.shares, 0);
        totals.shares = Math.max(totals.shares, rangeShares);
        totals.engagement = totals.likes + totals.comments + totals.shares;
      }
    } catch (err) {
      analyticsNotice = err instanceof Error ? err.message : "YouTube Analytics API unavailable; using Data API totals";
    }
  }

  return {
    platform: "youtube" as const,
    configured: true,
    analyticsApiSupported,
    analyticsNotice: analyticsNotice || undefined,
    channel: channel
      ? {
          id: channel.id,
          title: channel.snippet?.title,
          subscribers: parseNum(channel.statistics?.subscriberCount),
          videoCount: parseNum(channel.statistics?.videoCount),
        }
      : null,
    metrics: totals,
    daily,
    videosCount: videos.length,
  };
};
