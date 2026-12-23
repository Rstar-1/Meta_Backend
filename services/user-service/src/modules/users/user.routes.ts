import { Router, type RequestHandler } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, optionalAuth, upload } from "../../../../../shared/middlewares";
import { toBool } from "../../../../../shared/utils";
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

/** Lets public website storefront requests (`?website=true`) read vendor profiles without a dashboard JWT. */
const allowWebsiteOrAuth: RequestHandler = (req, res, next) => {
  if (toBool(req.query.website)) {
    optionalAuth(req, res, next);
    return;
  }
  authMiddleware(req, res, (err) => {
    if (err) {
      next(err);
      return;
    }
    checkPermission(PERMISSIONS.USER_VIEW)(req, res, next);
  });
};

const router = Router();

router.get("/profile", authMiddleware, getProfile);
router.put("/profile", authMiddleware, userUpload, updateProfile);
router.post(
  "/upload-documents",
  authMiddleware,
  upload.fields([
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCard", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  uploadDocuments
);

router.get("/", allowWebsiteOrAuth, getUsers);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.USER_CREATE), userUpload, createUser);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.USER_DELETE), handleFormData, bulkDeleteUsers);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.USER_DELETE), handleFormData, bulkDeleteUsers);
router.get("/:id", allowWebsiteOrAuth, getUserById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.USER_UPDATE), userUpload, updateUser);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.USER_UPDATE), userUpload, updateUser);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.USER_DELETE), deleteUser);

export default router;
