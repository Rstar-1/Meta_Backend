import { Router } from "express";
import scheduleRoutes from "../modules/schedules/schedule.routes";

const router = Router();

router.use("/schedules", scheduleRoutes);

export default router;
