import { Router, type NextFunction, type Request, type Response } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData } from "../../../../../shared/middlewares";
import {
  bulkDeleteProjects,
  createProject,
  deleteProject,
  getProjectById,
  getProjectCredentials,
  getProjects,
  updateProject,
} from "./project.controller";

const ALLOWED_INTERNAL_CALLERS = new Set(["github-service", "hostinger-service", "social-service", "auth-service"]);

const internalOrAuth = (req: Request, res: Response, next: NextFunction): void => {
  const caller = String(req.header("x-internal-service") || "").trim().toLowerCase();
  if (ALLOWED_INTERNAL_CALLERS.has(caller)) {
    next();
    return;
  }
  authMiddleware(req, res, next);
};

const router = Router();

router.get("/internal/credentials/:type", internalOrAuth, getProjectCredentials);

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
