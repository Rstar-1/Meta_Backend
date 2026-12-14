import { Router } from "express";
import { authMiddleware } from "../../../../../shared/middlewares";
import {
  controlVirtualMachine,
  getDnsZone,
  getDomainDetails,
  getDomains,
  getOrders,
  getOverview,
  getStatus,
  getSubscriptions,
  getVirtualMachineDetails,
  getVirtualMachineMetrics,
  getVirtualMachines,
  getWebsiteAnalytics,
  getWebsites,
  updateDnsZone,
} from "./hostinger.controller";

const router = Router();

router.use(authMiddleware);

router.get("/status", getStatus);
router.get("/overview", getOverview);
router.get("/domains", getDomains);
router.get("/domains/:domain", getDomainDetails);
router.get("/domains/:domain/dns", getDnsZone);
router.put("/domains/:domain/dns", updateDnsZone);
router.get("/websites", getWebsites);
router.get("/websites/:domain/analytics", getWebsiteAnalytics);
router.get("/orders", getOrders);
router.get("/subscriptions", getSubscriptions);
router.get("/vps", getVirtualMachines);
router.get("/vps/:id", getVirtualMachineDetails);
router.get("/vps/:id/metrics", getVirtualMachineMetrics);
router.post("/vps/:id/:action", controlVirtualMachine);

export default router;
