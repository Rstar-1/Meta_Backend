import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, uploadSocialMedia } from "../../../../../shared/middlewares";
import {
  approvePost,
  createPost,
  deletePost,
  disconnectConnection,
  generateAiContent,
  getAnalytics,
  getConnections,
  getFeed,
  getOAuthUrl,
  getOverview,
  getPosts,
  getStatus,
  oauthCallback,
  oauthExchange,
  publishPost,
  saveCredentials,
  updatePost,
} from "./social.controller";

const router = Router();

router.get("/:platform/oauth/callback", oauthCallback);

router.use(authMiddleware);

router.get("/status", getStatus);
router.get("/overview", checkPermission(PERMISSIONS.SOCIAL_VIEW), getOverview);
router.get("/feed", checkPermission(PERMISSIONS.SOCIAL_VIEW), getFeed);
router.get("/analytics", checkPermission(PERMISSIONS.SOCIAL_VIEW), getAnalytics);
router.get("/:platform/oauth/url", getOAuthUrl);
router.post("/:platform/oauth/callback", oauthCallback);
router.post("/:platform/oauth/exchange", oauthExchange);
router.get("/connections", checkPermission(PERMISSIONS.SOCIAL_VIEW), getConnections);
router.delete("/connections/:id", checkPermission(PERMISSIONS.SOCIAL_DELETE), disconnectConnection);
router.post("/credentials", checkPermission(PERMISSIONS.SOCIAL_CREATE), saveCredentials);
router.post("/ai/generate", checkPermission(PERMISSIONS.SOCIAL_CREATE), generateAiContent);

router.get("/posts", checkPermission(PERMISSIONS.SOCIAL_VIEW), getPosts);
router.post("/posts", checkPermission(PERMISSIONS.SOCIAL_CREATE), uploadSocialMedia, createPost);
router.put("/posts/:id", checkPermission(PERMISSIONS.SOCIAL_CREATE), uploadSocialMedia, updatePost);
router.patch("/posts/:id", checkPermission(PERMISSIONS.SOCIAL_CREATE), uploadSocialMedia, updatePost);
router.post("/posts/:id/approve", checkPermission(PERMISSIONS.SOCIAL_APPROVE), approvePost);
router.post("/posts/:id/publish", checkPermission(PERMISSIONS.SOCIAL_PUBLISH), publishPost);
router.delete("/posts/:id", checkPermission(PERMISSIONS.SOCIAL_DELETE), deletePost);

export default router;
