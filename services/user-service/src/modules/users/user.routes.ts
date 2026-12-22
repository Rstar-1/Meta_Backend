import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload } from "../../../../../shared/middlewares";
import {
  bulkDeleteUsers,
  createUser,
  deleteUser,
  getProfile,
  getUserById,
  getUsers,
  updateProfile,
  updateUser,
  uploadDocuments,
} from "./user.controller";

const userUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "alternatelogo", maxCount: 1 },
  { name: "gstCertificate", maxCount: 1 },
  { name: "panCard", maxCount: 1 },
  { name: "shopPhoto", maxCount: 1 },
]);

const router = Router();

router.use(authMiddleware);

router.get("/profile", getProfile);
router.put("/profile", userUpload, updateProfile);
router.post(
  "/upload-documents",
  upload.fields([
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCard", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  uploadDocuments
);

router.get("/", checkPermission(PERMISSIONS.USER_VIEW), getUsers);
router.post("/", checkPermission(PERMISSIONS.USER_CREATE), userUpload, createUser);
router.post("/bulk-delete", checkPermission(PERMISSIONS.USER_DELETE), handleFormData, bulkDeleteUsers);
router.delete("/bulk-delete", checkPermission(PERMISSIONS.USER_DELETE), handleFormData, bulkDeleteUsers);
router.get("/:id", checkPermission(PERMISSIONS.USER_VIEW), getUserById);
router.put("/:id", checkPermission(PERMISSIONS.USER_UPDATE), userUpload, updateUser);
router.patch("/:id", checkPermission(PERMISSIONS.USER_UPDATE), userUpload, updateUser);
router.delete("/:id", checkPermission(PERMISSIONS.USER_DELETE), deleteUser);

export default router;
