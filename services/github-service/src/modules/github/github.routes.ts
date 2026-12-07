import { Router } from "express";
import { authMiddleware } from "../../../../../shared/middlewares";
import {
  getOverview,
  getRepoCommits,
  getRepoDetails,
  getRepos,
  getRepoTraffic,
  getRepoWorkflows,
  getStatus,
} from "./github.controller";

const router = Router();

router.use(authMiddleware);

router.get("/status", getStatus);
router.get("/overview", getOverview);
router.get("/repos", getRepos);
router.get("/repos/:owner/:repo", getRepoDetails);
router.get("/repos/:owner/:repo/commits", getRepoCommits);
router.get("/repos/:owner/:repo/workflows", getRepoWorkflows);
router.get("/repos/:owner/:repo/traffic", getRepoTraffic);

export default router;
