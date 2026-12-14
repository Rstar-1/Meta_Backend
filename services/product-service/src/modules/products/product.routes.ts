import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload, uploadCsv } from "../../../../../shared/middlewares";
import {
  addReview,
  bulkDeleteProducts,
  bulkUploadProductsCsv,
  createProduct,
  deleteProduct,
  deleteReview,
  exportProductsCsv,
  getProductById,
  getProducts,
  updateProduct,
} from "./product.controller";

const router = Router();

const productFiles = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "images", maxCount: 10 },
]);

router.get("/", getProducts);
router.get("/exportcsv", authMiddleware, exportProductsCsv);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_CREATE), productFiles, createProduct);

router.post("/bulk-upload", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_CREATE), uploadCsv, bulkUploadProductsCsv);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_DELETE), handleFormData, bulkDeleteProducts);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_DELETE), handleFormData, bulkDeleteProducts);

router.post("/:id/reviews", authMiddleware, addReview);
router.delete("/:id/reviews/:reviewId", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_UPDATE), deleteReview);

router.get("/:id", getProductById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_UPDATE), productFiles, updateProduct);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_UPDATE), productFiles, updateProduct);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.PRODUCT_DELETE), deleteProduct);

export default router;
