import { GATEWAY_ENV } from "./env";

export const SERVICES = {
  role: { name: "role-service", url: GATEWAY_ENV.ROLE_SERVICE_URL, port: 8001 },
  auth: { name: "auth-service", url: GATEWAY_ENV.AUTH_SERVICE_URL, port: 8002 },
  user: { name: "user-service", url: GATEWAY_ENV.USER_SERVICE_URL, port: 8003 },
  leads: { name: "leads-service", url: GATEWAY_ENV.LEADS_SERVICE_URL, port: 8004 },
  hostinger: { name: "hostinger-service", url: GATEWAY_ENV.HOSTINGER_SERVICE_URL, port: 8006 },
  project: { name: "project-service", url: GATEWAY_ENV.PROJECT_SERVICE_URL, port: 8007 },
  github: { name: "github-service", url: GATEWAY_ENV.GITHUB_SERVICE_URL, port: 8008 },
  social: { name: "social-service", url: GATEWAY_ENV.SOCIAL_SERVICE_URL, port: 8009 },
  blog: { name: "blog-service", url: GATEWAY_ENV.BLOG_SERVICE_URL, port: 8010 },
  product: { name: "product-service", url: GATEWAY_ENV.PRODUCT_SERVICE_URL, port: 8011 },
  seo: { name: "seo-service", url: GATEWAY_ENV.SEO_SERVICE_URL, port: 8012 },
  location: { name: "location-service", url: GATEWAY_ENV.LOCATION_SERVICE_URL, port: 8013 },
  notification: { name: "notification-service", url: GATEWAY_ENV.NOTIFICATION_SERVICE_URL, port: 8014 },
  scheduler: { name: "scheduler-service", url: GATEWAY_ENV.SCHEDULER_SERVICE_URL, port: 8015 },
  hr: { name: "hr-service", url: GATEWAY_ENV.HR_SERVICE_URL, port: 8016 },
} as const;
