import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, optionalAuth, uploadCsv } from "../../../../../shared/middlewares";
import {
  bulkDeleteLeads,
  bulkUploadLeadsCsv,
  createLead,
  deleteLead,
  exportLeadsCsv,
  getLeadById,
  getLeads,
  updateLead,
  updateLeadSeverity,
} from "./lead.controller";

const router = Router();

router.post("/", optionalAuth, handleFormData, createLead);

router.get("/", authMiddleware, checkPermission(PERMISSIONS.LEAD_VIEW), getLeads);
router.get("/exportcsv", authMiddleware, checkPermission(PERMISSIONS.LEAD_VIEW), exportLeadsCsv);
router.post("/bulk-upload", authMiddleware, checkPermission(PERMISSIONS.LEAD_VIEW), uploadCsv, bulkUploadLeadsCsv);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.LEAD_DELETE), handleFormData, bulkDeleteLeads);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.LEAD_DELETE), handleFormData, bulkDeleteLeads);
router.get("/:id", authMiddleware, checkPermission(PERMISSIONS.LEAD_VIEW), getLeadById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.LEAD_UPDATE), handleFormData, updateLead);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.LEAD_UPDATE), handleFormData, updateLead);
router.patch("/:id/severity", authMiddleware, checkPermission(PERMISSIONS.LEAD_UPDATE), updateLeadSeverity);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.LEAD_DELETE), deleteLead);

export default router;
