import { Router } from "express";
import { authMiddleware, handleFormData } from "../../../../../shared/middlewares";
import {
  bulkDeleteReviews,
  createReview,
  deleteReview,
  getReviewById,
  getReviews,
  updateReview,
} from "./review.controller";

const router = Router();

router.get("/", getReviews);
router.post("/", authMiddleware, createReview);
router.post("/bulk-delete", authMiddleware, handleFormData, bulkDeleteReviews);
router.delete("/bulk-delete", authMiddleware, handleFormData, bulkDeleteReviews);
router.get("/:id", getReviewById);
router.put("/:id", authMiddleware, updateReview);
router.patch("/:id", authMiddleware, updateReview);
router.delete("/:id", authMiddleware, deleteReview);

export default router;
