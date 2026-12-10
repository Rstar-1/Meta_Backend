import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload } from "../../../../../shared/middlewares";
import {
  bulkDeleteLocations,
  createLocation,
  deleteLocation,
  getLocationById,
  getLocations,
  updateLocation,
} from "./location.controller";

const router = Router();
const canManage = [authMiddleware, checkPermission(PERMISSIONS.LOCATION_CREATE)];

router.get("/", getLocations);
router.post("/bulk-delete", ...canManage, handleFormData, bulkDeleteLocations);
router.delete("/bulk-delete", ...canManage, handleFormData, bulkDeleteLocations);
router.post("/", ...canManage, upload.single("image"), createLocation);

router.get("/:id", getLocationById);
router.put("/:id", ...canManage, upload.single("image"), updateLocation);
router.patch("/:id", ...canManage, upload.single("image"), updateLocation);
router.delete("/:id", ...canManage, deleteLocation);

export default router;
