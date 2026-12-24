import { Router } from "express";
import { SERVICES } from "../config/services.config";

const router = Router();

const probeService = async (name: string, url: string) => {
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    return { service: name, url, status: res.ok ? "up" : "degraded", statusCode: res.status };
  } catch (error) {
    return {
      service: name,
      url,
      status: "down",
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

router.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Ecom API Gateway running 🚀",
    services: {
      role: SERVICES.role.url,
      auth: SERVICES.auth.url,
      user: SERVICES.user.url,
      leads: SERVICES.leads.url,
      builder: SERVICES.builder.url,
      project: SERVICES.project.url,
      social: SERVICES.social.url,
      blog: SERVICES.blog.url,
      product: SERVICES.product.url,
      seo: SERVICES.seo.url,
      location: SERVICES.location.url,
      notification: SERVICES.notification.url,
      scheduler: SERVICES.scheduler.url,
      hr: SERVICES.hr.url,
      account: SERVICES.account.url,
      cms: SERVICES.cms.url,
    },
  });
});

router.get("/health", async (_req, res) => {
  const downstream = await Promise.all([
    probeService(SERVICES.role.name, SERVICES.role.url),
    probeService(SERVICES.auth.name, SERVICES.auth.url),
    probeService(SERVICES.user.name, SERVICES.user.url),
    probeService(SERVICES.leads.name, SERVICES.leads.url),
    probeService(SERVICES.builder.name, SERVICES.builder.url),
    probeService(SERVICES.project.name, SERVICES.project.url),
    probeService(SERVICES.social.name, SERVICES.social.url),
    probeService(SERVICES.blog.name, SERVICES.blog.url),
    probeService(SERVICES.product.name, SERVICES.product.url),
    probeService(SERVICES.seo.name, SERVICES.seo.url),
    probeService(SERVICES.location.name, SERVICES.location.url),
    probeService(SERVICES.notification.name, SERVICES.notification.url),
    probeService(SERVICES.scheduler.name, SERVICES.scheduler.url),
    probeService(SERVICES.hr.name, SERVICES.hr.url),
    probeService(SERVICES.account.name, SERVICES.account.url),
    probeService(SERVICES.cms.name, SERVICES.cms.url),
  ]);

  const allUp = downstream.every((s) => s.status === "up");
  res.json({
    success: true,
    service: "gateway",
    status: allUp ? "ok" : "degraded",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    services: downstream,
  });
});

export default router;
