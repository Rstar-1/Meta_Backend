import { Router } from "express";
import hostingerRoutes from "../modules/hostinger/hostinger.routes";

const router = Router();
router.use("/hostinger", hostingerRoutes);

export default router;
