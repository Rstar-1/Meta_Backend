import { Router } from "express";
import logsRoutes from "../modules/logs/logs.routes";

const router = Router();
router.use("/logs", logsRoutes);

export default router;
