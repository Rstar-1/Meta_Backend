import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "hostinger-service",
  PORT: ENV.HOSTINGER_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
  HOSTINGER_TOKEN: ENV.HOSTINGER_TOKEN,
  HOSTINGER_API_BASE_URL: ENV.HOSTINGER_API_BASE_URL,
});
