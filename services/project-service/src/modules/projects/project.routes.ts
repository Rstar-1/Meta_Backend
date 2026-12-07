import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData } from "../../../../../shared/middlewares";
import {
  bulkDeleteProjects,
  createProject,
  deleteProject,
  getProjectById,
  getProjects,
  updateProject,
} from "./project.controller";

const router = Router();

router.use(authMiddleware);

router.get("/", checkPermission(PERMISSIONS.PROJECT_VIEW), getProjects);
router.post("/", checkPermission(PERMISSIONS.PROJECT_CREATE), handleFormData, createProject);
router.post("/bulk-delete", checkPermission(PERMISSIONS.PROJECT_DELETE), handleFormData, bulkDeleteProjects);
router.delete("/bulk-delete", checkPermission(PERMISSIONS.PROJECT_DELETE), handleFormData, bulkDeleteProjects);
router.get("/:id", checkPermission(PERMISSIONS.PROJECT_VIEW), getProjectById);
router.put("/:id", checkPermission(PERMISSIONS.PROJECT_UPDATE), handleFormData, updateProject);
router.patch("/:id", checkPermission(PERMISSIONS.PROJECT_UPDATE), handleFormData, updateProject);
router.delete("/:id", checkPermission(PERMISSIONS.PROJECT_DELETE), deleteProject);

export default router;
