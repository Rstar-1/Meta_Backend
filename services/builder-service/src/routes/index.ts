import { Router } from "express";
import githubRoutes from "../modules/github/github.routes";
import hostingerRoutes from "../modules/hostinger/hostinger.routes";

const router = Router();
router.use("/github", githubRoutes);
router.use("/hostinger", hostingerRoutes);

export default router;
