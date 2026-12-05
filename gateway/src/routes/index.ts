import { Router } from "express";
import { authProxy, leadsProxy, logsProxy, roleProxy, userProxy } from "../proxies";
import healthRoutes from "./health.routes";

const router = Router();

router.use("/", healthRoutes);

router.use("/api/roles", roleProxy);
router.use("/api/auth", authProxy);
router.use("/api/users", userProxy);
router.use("/api/leads", leadsProxy);
router.use("/api/logs", logsProxy);

export default router;
