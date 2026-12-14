import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "builder-service",
  PORT: ENV.BUILDER_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
  GITHUB_API_BASE_URL: ENV.GITHUB_API_BASE_URL,
  HOSTINGER_API_BASE_URL: ENV.HOSTINGER_API_BASE_URL,
});
