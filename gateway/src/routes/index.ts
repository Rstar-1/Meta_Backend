import { Router } from "express";
import {
  accountProxy,
  authProxy,
  blogProxy,
  builderProxy,
  cmsProxy,
  hrProxy,
  leadsProxy,
  locationProxy,
  notificationProxy,
  productProxy,
  projectProxy,
  roleProxy,
  schedulerProxy,
  seoProxy,
  socialProxy,
  userProxy,
} from "../proxies";
import healthRoutes from "./health.routes";
import mediaRoutes from "./media.routes";

const router = Router();

router.use("/", healthRoutes);
router.use("/api/media", mediaRoutes);

router.use("/api/roles", roleProxy);
router.use("/api/auth", authProxy);
router.use("/api/users", userProxy);
router.use("/api/leads", leadsProxy);
router.use("/api/hostinger", builderProxy);
router.use("/api/projects", projectProxy);
router.use("/api/github", builderProxy);
router.use("/api/builder", builderProxy);
router.use("/api/social", socialProxy);
router.use("/api/blogs", blogProxy);
router.use("/api/blog-categories", blogProxy);
router.use("/api/products", productProxy);
router.use("/api/categories", productProxy);
router.use("/api/product-categories", productProxy);
router.use("/api/reviews", productProxy);
router.use("/api/seo", seoProxy);
router.use("/api/cms", cmsProxy);
router.use("/api/locations", locationProxy);
router.use("/api/notifications", notificationProxy);
router.use("/api/schedules", schedulerProxy);
router.use("/api/companies", hrProxy);
router.use("/api/employees", hrProxy);
router.use("/api/hr", hrProxy);
router.use("/api/account", accountProxy);
router.use("/api/accountant", accountProxy);

export default router;
