import type { ParamsDictionary } from "express-serve-static-core";
import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { fileUrl } from "../../../../../shared/middlewares";
import { str, successResponse, toBool } from "../../../../../shared/utils";
import type {
  ApproveSocialPostBody,
  CreateSocialPostBody,
  GenerateSocialAiBody,
  OAuthExchangeBody,
  SaveSocialCredentialsBody,
  SocialAnalyticsQuery,
  SocialPostListQuery,
} from "./social.types";
import * as service from "./social.service";

interface PlatformParams extends ParamsDictionary {
  platform: string;
}

const readOverrides = (req: {
  header: (name: string) => string | undefined;
  query?: object;
}): service.CredentialOverrides => {
  const q = (req.query ?? {}) as Record<string, unknown>;
  return {
    youtubeToken: req.header("x-youtube-token") || (typeof q.youtubeToken === "string" ? q.youtubeToken : undefined),
    facebookToken: req.header("x-facebook-token") || (typeof q.facebookToken === "string" ? q.facebookToken : undefined),
    instagramToken: req.header("x-instagram-token") || (typeof q.instagramToken === "string" ? q.instagramToken : undefined),
    projectId: req.header("x-project-id") || (typeof q.projectId === "string" ? q.projectId : undefined),
  };
};

export const getStatus: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getStatus(readOverrides(req));
    successResponse(res, data, "Social configuration status fetched");
  } catch (error) {
    next(error);
  }
};

export const getOverview: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getOverview(readOverrides(req));
    successResponse(res, data, "Social overview fetched");
  } catch (error) {
    next(error);
  }
};

export const getFeed: ApiHandler<EmptyParams, never, { platform?: string }> = async (req, res, next) => {
  try {
    const data = await service.getFeed(req.query.platform, readOverrides(req));
    successResponse(res, data, "Social published feed fetched");
  } catch (error) {
    next(error);
  }
};

export const getAnalytics: ApiHandler<EmptyParams, never, SocialAnalyticsQuery> = async (req, res, next) => {
  try {
    const data = await service.getAnalytics(req.query, readOverrides(req));
    successResponse(res, data, "Social analytics fetched");
  } catch (error) {
    next(error);
  }
};

export const getOAuthUrl: ApiHandler<PlatformParams> = async (req, res, next) => {
  try {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const data = await service.getOAuthUrl(req.params.platform, readOverrides(req), {
      redirectUri: typeof q.redirectUri === "string" ? q.redirectUri : undefined,
      clientProfile: typeof q.clientProfile === "string" ? q.clientProfile : undefined,
    });
    successResponse(res, data, "OAuth URL generated");
  } catch (error) {
    next(error);
  }
};

export const oauthCallback: ApiHandler<PlatformParams, OAuthExchangeBody> = async (req, res, next) => {
  try {
    const isGet = req.method === "GET";
    const q = (req.query ?? {}) as Record<string, unknown>;
    const body = (req.body ?? {}) as OAuthExchangeBody;
    const code = str(isGet ? q.code : body.code);
    const redirectUri = str(isGet ? q.redirectUri : body.redirectUri) || undefined;
    const clientProfile = str(body.clientProfile) || "Workspace Default";
    const overrides = readOverrides(req);
    if (body.projectId && !overrides.projectId) {
      overrides.projectId = body.projectId;
    }
    const data = await service.exchangeOAuthCode(
      req.params.platform,
      code,
      redirectUri,
      overrides,
      clientProfile
    );
    successResponse(res, data, "OAuth connected successfully");
  } catch (error) {
    next(error);
  }
};

export const oauthExchange: ApiHandler<PlatformParams, OAuthExchangeBody> = async (req, res, next) => {
  try {
    const overrides = readOverrides(req);
    if (req.body?.projectId && !overrides.projectId) {
      overrides.projectId = req.body.projectId;
    }
    const data = await service.exchangeOAuthCode(
      req.params.platform,
      str(req.body?.code),
      req.body?.redirectUri,
      overrides,
      req.body?.clientProfile || "Workspace Default"
    );
    successResponse(res, data, "OAuth code exchanged");
  } catch (error) {
    next(error);
  }
};

export const getConnections: ApiHandler<EmptyParams, never, { platform?: string }> = async (req, res, next) => {
  try {
    const data = await service.getConnections(req.query.platform, readOverrides(req));
    successResponse(res, data, "Social connections fetched");
  } catch (error) {
    next(error);
  }
};

export const disconnectConnection: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.disconnectConnection(req.params.id);
    successResponse(res, data, "Social connection disconnected");
  } catch (error) {
    next(error);
  }
};

export const generateAiContent: ApiHandler<EmptyParams, GenerateSocialAiBody> = async (req, res, next) => {
  try {
    const data = await service.generateAiContent(req.body ?? {});
    successResponse(res, data, "AI social content generated");
  } catch (error) {
    next(error);
  }
};

export const saveCredentials: ApiHandler<EmptyParams, SaveSocialCredentialsBody> = async (req, res, next) => {
  try {
    const data = await service.saveCredentials(req.body ?? {}, readOverrides(req));
    successResponse(res, data, "Social OAuth credentials saved");
  } catch (error) {
    next(error);
  }
};

const collectUploadedUrls = (req: {
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | Record<string, Express.Multer.File[]>;
}): string[] => {
  const list: Express.Multer.File[] = [];
  if (req.file) list.push(req.file);
  if (Array.isArray(req.files)) {
    list.push(...req.files);
  } else if (req.files && typeof req.files === "object") {
    for (const key of Object.keys(req.files)) {
      const group = req.files[key];
      if (Array.isArray(group)) list.push(...group);
    }
  }
  return list
    .map((f) => {
      const remote = fileUrl(f);
      if (remote) return remote;
      if (f.buffer && f.mimetype) {
        return `data:${f.mimetype};base64,${f.buffer.toString("base64")}`;
      }
      return "";
    })
    .filter(Boolean);
};

const attachUploadedMedia = (req: {
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | Record<string, Express.Multer.File[]>;
  body?: CreateSocialPostBody;
}): CreateSocialPostBody => {
  const body = { ...(req.body ?? {}) };
  const uploaded = collectUploadedUrls(req);
  if (uploaded.length > 0) {
    const existing = Array.isArray(body.mediaUrls)
      ? body.mediaUrls.map((u) => str(u)).filter(Boolean)
      : str(body.mediaUrls)
          .split(",")
          .map((u) => u.trim())
          .filter(Boolean);
    const merged = Array.from(new Set([...uploaded, ...existing]));
    if (!str(body.mediaUrl)) body.mediaUrl = merged[0] || "";
    body.mediaUrls = merged;
  }
  return body;
};

export const createPost: ApiHandler<EmptyParams, CreateSocialPostBody> = async (req, res, next) => {
  try {
    const body = attachUploadedMedia(req);
    const creator = body.createdBy || body.userId || req.user?.id;
    const data = await service.createSocialPost(body, creator, readOverrides(req));
    successResponse(res, data, "Social post created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getPosts: ApiHandler<EmptyParams, never, SocialPostListQuery> = async (req, res, next) => {
  try {
    const data = await service.getSocialPosts(req.query);
    successResponse(res, data, "Social posts queue fetched");
  } catch (error) {
    next(error);
  }
};

export const updatePost: ApiHandler<IdParams, CreateSocialPostBody> = async (req, res, next) => {
  try {
    const body = attachUploadedMedia(req);
    const data = await service.updateSocialPost(req.params.id, body);
    successResponse(res, data, "Social post updated");
  } catch (error) {
    next(error);
  }
};

export const approvePost: ApiHandler<IdParams, ApproveSocialPostBody> = async (req, res, next) => {
  try {
    const data = await service.approveSocialPost(
      req.params.id,
      req.body ?? {},
      req.user?.id,
      readOverrides(req)
    );
    successResponse(res, data, "Social post approval updated");
  } catch (error) {
    next(error);
  }
};

export const publishPost: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.publishSocialPost(req.params.id, readOverrides(req));
    successResponse(res, data, "Social post published");
  } catch (error) {
    next(error);
  }
};

export const deletePost: ApiHandler<IdParams, never, { permanent?: string | boolean }> = async (req, res, next) => {
  try {
    const data = await service.deleteSocialPost(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, "Social post deleted");
  } catch (error) {
    next(error);
  }
};
