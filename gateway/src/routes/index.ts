import { Router } from "express";
import { authProxy, githubProxy, hostingerProxy, leadsProxy, logsProxy, projectProxy, roleProxy, userProxy } from "../proxies";
import healthRoutes from "./health.routes";

const router = Router();

router.use("/", healthRoutes);

router.use("/api/roles", roleProxy);
router.use("/api/auth", authProxy);
router.use("/api/users", userProxy);
router.use("/api/leads", leadsProxy);
router.use("/api/logs", logsProxy);
router.use("/api/hostinger", hostingerProxy);
router.use("/api/projects", projectProxy);
router.use("/api/github", githubProxy);

export default router;
