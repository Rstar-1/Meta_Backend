import { GATEWAY_ENV } from "./env";

export const SERVICES = {
  role: { name: "role-service", url: GATEWAY_ENV.ROLE_SERVICE_URL, port: 8001 },
  auth: { name: "auth-service", url: GATEWAY_ENV.AUTH_SERVICE_URL, port: 8002 },
  user: { name: "user-service", url: GATEWAY_ENV.USER_SERVICE_URL, port: 8003 },
  leads: { name: "leads-service", url: GATEWAY_ENV.LEADS_SERVICE_URL, port: 8004 },
  logs: { name: "logs-service", url: GATEWAY_ENV.LOGS_SERVICE_URL, port: 8005 },
  hostinger: { name: "hostinger-service", url: GATEWAY_ENV.HOSTINGER_SERVICE_URL, port: 8006 },
  project: { name: "project-service", url: GATEWAY_ENV.PROJECT_SERVICE_URL, port: 8007 },
  github: { name: "github-service", url: GATEWAY_ENV.GITHUB_SERVICE_URL, port: 8008 },
} as const;
