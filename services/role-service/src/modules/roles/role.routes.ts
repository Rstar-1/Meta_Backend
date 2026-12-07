import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData } from "../../../../../shared/middlewares";
import {
  bulkDeleteRoles,
  createRole,
  deleteRole,
  getRoleById,
  getRoles,
  updateRole,
} from "./role.controller";

const router = Router();

router.get("/", getRoles);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.ROLE_CREATE), handleFormData, createRole);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.ROLE_DELETE), handleFormData, bulkDeleteRoles);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.ROLE_DELETE), handleFormData, bulkDeleteRoles);
router.get("/:id", getRoleById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.ROLE_UPDATE), handleFormData, updateRole);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.ROLE_DELETE), deleteRole);

export default router;
