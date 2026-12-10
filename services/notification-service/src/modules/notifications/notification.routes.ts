import { Router } from "express";
import { authMiddleware } from "../../../../../shared/middlewares";
import {
  clearAll,
  deleteNotification,
  getNotifications,
  markAllAsRead,
  markAsRead,
  respondToAction,
} from "./notification.controller";

const router = Router();

router.use(authMiddleware);

router.get("/", getNotifications);
router.patch("/mark-all-read", markAllAsRead);
router.patch("/clear-all", clearAll);
router.delete("/clear-all", clearAll);
router.patch("/:id/read", markAsRead);
router.patch("/:id/action", respondToAction);
router.post("/:id/action", respondToAction);
router.delete("/:id", deleteNotification);

export default router;
