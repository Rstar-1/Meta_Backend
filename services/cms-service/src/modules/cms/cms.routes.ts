import { Router } from "express";
import { authMiddleware, handleFormData, uploadCmsMedia } from "../../../../../shared/middlewares";
import {
  bulkDeleteCmsPages,
  createCmsPage,
  deleteCmsPage,
  getCmsBySlug,
  getCmsPageById,
  getCmsPages,
  updateCmsPage,
  uploadCmsImage,
} from "./cms.controller";

const router = Router();

/* Public reads */
router.get("/", getCmsPages);
router.get("/by-slug", getCmsBySlug);

/* Dashboard writes */
router.post("/upload", authMiddleware, uploadCmsMedia, uploadCmsImage);
router.post("/bulk-delete", authMiddleware, handleFormData, bulkDeleteCmsPages);
router.delete("/bulk-delete", authMiddleware, handleFormData, bulkDeleteCmsPages);
router.post("/", authMiddleware, handleFormData, createCmsPage);

router.get("/:id", getCmsPageById);
router.put("/:id", authMiddleware, handleFormData, updateCmsPage);
router.patch("/:id", authMiddleware, handleFormData, updateCmsPage);
router.delete("/:id", authMiddleware, deleteCmsPage);

export default router;
