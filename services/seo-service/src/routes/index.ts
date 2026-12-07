import { Router } from "express";
import seoRoutes from "../modules/seo/seo.routes";

const router = Router();

router.use("/seo", seoRoutes);

export default router;
