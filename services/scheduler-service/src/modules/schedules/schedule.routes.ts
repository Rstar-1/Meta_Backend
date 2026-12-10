import { Router } from "express";
import { authMiddleware } from "../../../../../shared/middlewares";
import {
  bulkDeleteSchedules,
  createSchedule,
  deleteSchedule,
  getScheduleById,
  getSchedules,
  publishScheduleNow,
  updateSchedule,
} from "./schedule.controller";

const router = Router();

router.use(authMiddleware);

router.get("/", getSchedules);
router.post("/bulk-delete", bulkDeleteSchedules);
router.delete("/bulk-delete", bulkDeleteSchedules);
router.post("/", createSchedule);
router.post("/:id/publish", publishScheduleNow);

router.get("/:id", getScheduleById);
router.put("/:id", updateSchedule);
router.patch("/:id", updateSchedule);
router.delete("/:id", deleteSchedule);

export default router;
