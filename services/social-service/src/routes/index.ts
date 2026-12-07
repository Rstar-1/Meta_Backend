import { Router } from "express";
import socialRoutes from "../modules/social/social.routes";

const router = Router();
router.use("/social", socialRoutes);

export default router;
