import { Router } from "express";
import cmsRoutes from "../modules/cms/cms.routes";

const router = Router();

router.use("/", cmsRoutes);

export default router;
