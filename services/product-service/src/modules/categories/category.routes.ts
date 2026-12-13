import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload } from "../../../../../shared/middlewares";
import {
  bulkDeleteCategories,
  createCategory,
  deleteCategory,
  exportCategoriesCsv,
  getCategories,
  getCategoryById,
  updateCategory,
} from "./category.controller";

const router = Router();

router.get("/", getCategories);
router.get("/exportcsv", authMiddleware, exportCategoriesCsv);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_CREATE), upload.single("image"), createCategory);

router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_DELETE), handleFormData, bulkDeleteCategories);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_DELETE), handleFormData, bulkDeleteCategories);

router.get("/:id", getCategoryById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_UPDATE), upload.single("image"), updateCategory);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_UPDATE), upload.single("image"), updateCategory);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.CATEGORY_DELETE), deleteCategory);

export default router;
