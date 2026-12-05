import { Router } from "express";
import leadRoutes from "../modules/leads/lead.routes";

const router = Router();
router.use("/leads", leadRoutes);

export default router;
