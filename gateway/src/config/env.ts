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
  LOGS_SERVICE_URL: process.env.LOGS_SERVICE_URL || `http://localhost:${toPort("LOGS_SERVICE_PORT", 8005)}`,
  HOSTINGER_SERVICE_URL: process.env.HOSTINGER_SERVICE_URL || `http://localhost:${toPort("HOSTINGER_SERVICE_PORT", 8006)}`,
  PROJECT_SERVICE_URL: process.env.PROJECT_SERVICE_URL || `http://localhost:${toPort("PROJECT_SERVICE_PORT", 8007)}`,
  GITHUB_SERVICE_URL: process.env.GITHUB_SERVICE_URL || `http://localhost:${toPort("GITHUB_SERVICE_PORT", 8008)}`,
});
