import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "github-service",
  PORT: ENV.GITHUB_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
  GITHUB_API_BASE_URL: ENV.GITHUB_API_BASE_URL,
});
