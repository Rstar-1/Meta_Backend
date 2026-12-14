import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, uploadCsv } from "../../../../../shared/middlewares";
import {
  bulkDeleteBlogCategories,
  bulkUploadBlogCategoriesCsv,
  createBlogCategory,
  deleteBlogCategory,
  exportBlogCategoriesCsv,
  getBlogCategories,
  getBlogCategoryById,
  updateBlogCategory,
} from "./blogCategory.controller";

const router = Router();

router.get("/", getBlogCategories);
router.get("/exportcsv", authMiddleware, exportBlogCategoriesCsv);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.BLOG_CREATE), handleFormData, createBlogCategory);

router.post("/bulk-upload", authMiddleware, checkPermission(PERMISSIONS.BLOG_CREATE), uploadCsv, bulkUploadBlogCategoriesCsv);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), handleFormData, bulkDeleteBlogCategories);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), handleFormData, bulkDeleteBlogCategories);

router.get("/:id", getBlogCategoryById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_UPDATE), handleFormData, updateBlogCategory);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_UPDATE), handleFormData, updateBlogCategory);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), deleteBlogCategory);

export default router;
