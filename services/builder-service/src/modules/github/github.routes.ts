import { Router } from "express";
import { authMiddleware } from "../../../../../shared/middlewares";
import {
  getIssues,
  getOverview,
  getPulls,
  getRepoCommits,
  getRepoDetails,
  getRepos,
  getRepoTraffic,
  getRepoWorkflows,
  getStatus,
  getWorkflows,
} from "./github.controller";

const router = Router();

router.use(authMiddleware);

router.get("/status", getStatus);
router.get("/overview", getOverview);
router.get("/repos", getRepos);
router.get("/pulls", getPulls);
router.get("/issues", getIssues);
router.get("/workflows", getWorkflows);
router.get("/repos/:owner/:repo", getRepoDetails);
router.get("/repos/:owner/:repo/commits", getRepoCommits);
router.get("/repos/:owner/:repo/workflows", getRepoWorkflows);
router.get("/repos/:owner/:repo/traffic", getRepoTraffic);

export default router;
