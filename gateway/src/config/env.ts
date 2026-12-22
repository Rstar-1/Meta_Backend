import { loadEnvFile } from "../../../shared/utils/envLoader";

const envType = loadEnvFile();

const toPort = (key: string, fallback: number): number => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const GATEWAY_ENV = Object.freeze({
  NODE_ENV: envType,
  PORT: toPort("GATEWAY_PORT", toPort("PORT", 5000)),
  ROLE_SERVICE_URL: process.env.ROLE_SERVICE_URL || `http://localhost:${toPort("ROLE_SERVICE_PORT", 8001)}`,
  AUTH_SERVICE_URL: process.env.AUTH_SERVICE_URL || `http://localhost:${toPort("AUTH_SERVICE_PORT", 8002)}`,
  USER_SERVICE_URL: process.env.USER_SERVICE_URL || `http://localhost:${toPort("USER_SERVICE_PORT", 8003)}`,
  LEADS_SERVICE_URL: process.env.LEADS_SERVICE_URL || `http://localhost:${toPort("LEADS_SERVICE_PORT", 8004)}`,
  BUILDER_SERVICE_URL: process.env.BUILDER_SERVICE_URL || `http://localhost:${toPort("BUILDER_SERVICE_PORT", 8017)}`,
  PROJECT_SERVICE_URL: process.env.PROJECT_SERVICE_URL || `http://localhost:${toPort("PROJECT_SERVICE_PORT", 8007)}`,
  SOCIAL_SERVICE_URL: process.env.SOCIAL_SERVICE_URL || `http://localhost:${toPort("SOCIAL_SERVICE_PORT", 8009)}`,
  BLOG_SERVICE_URL: process.env.BLOG_SERVICE_URL || `http://localhost:${toPort("BLOG_SERVICE_PORT", 8010)}`,
  PRODUCT_SERVICE_URL: process.env.PRODUCT_SERVICE_URL || `http://localhost:${toPort("PRODUCT_SERVICE_PORT", 8011)}`,
  SEO_SERVICE_URL: process.env.SEO_SERVICE_URL || `http://localhost:${toPort("SEO_SERVICE_PORT", 8012)}`,
  LOCATION_SERVICE_URL: process.env.LOCATION_SERVICE_URL || `http://localhost:${toPort("LOCATION_SERVICE_PORT", 8013)}`,
  NOTIFICATION_SERVICE_URL: process.env.NOTIFICATION_SERVICE_URL || `http://localhost:${toPort("NOTIFICATION_SERVICE_PORT", 8014)}`,
  SCHEDULER_SERVICE_URL: process.env.SCHEDULER_SERVICE_URL || `http://localhost:${toPort("SCHEDULER_SERVICE_PORT", 8015)}`,
  HR_SERVICE_URL: process.env.HR_SERVICE_URL || `http://localhost:${toPort("HR_SERVICE_PORT", 8016)}`,
  ACCOUNT_SERVICE_URL: process.env.ACCOUNT_SERVICE_URL || `http://localhost:${toPort("ACCOUNT_SERVICE_PORT", 8018)}`,
  CMS_SERVICE_URL: process.env.CMS_SERVICE_URL || `http://localhost:${toPort("CMS_SERVICE_PORT", 8019)}`,
});
