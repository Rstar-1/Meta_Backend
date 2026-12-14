import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload, uploadCsv } from "../../../../../shared/middlewares";
import {
  bulkDeleteSeo,
  bulkUploadSeoCsv,
  createSeo,
  deleteSeo,
  exportSeoCsv,
  getSeoById,
  getSeoByPage,
  getSeoByPath,
  getSeoList,
  updateSeo,
  uploadImage,
} from "./seo.controller";

const router = Router();
const canManage = [authMiddleware, checkPermission(PERMISSIONS.SEO_MANAGE)];

/* Public reads */
router.get("/", getSeoList);
router.get("/exportcsv", authMiddleware, exportSeoCsv);
router.get("/by-path", getSeoByPath);
router.get("/page/:page", getSeoByPage);

/* Dashboard */
router.post("/upload", ...canManage, upload.single("image"), uploadImage);
router.post("/bulk-upload", ...canManage, uploadCsv, bulkUploadSeoCsv);
router.post("/bulk-delete", ...canManage, handleFormData, bulkDeleteSeo);
router.delete("/bulk-delete", ...canManage, handleFormData, bulkDeleteSeo);
router.post("/", ...canManage, upload.single("image"), createSeo);

router.get("/:id", getSeoById);
router.put("/:id", ...canManage, upload.single("image"), updateSeo);
router.patch("/:id", ...canManage, upload.single("image"), updateSeo);
router.delete("/:id", ...canManage, deleteSeo);

export default router;
