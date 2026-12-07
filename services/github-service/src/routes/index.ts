import { Router } from "express";
import githubRoutes from "../modules/github/github.routes";

const router = Router();
router.use("/github", githubRoutes);

export default router;
