import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "logs-service",
  PORT: ENV.LOGS_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
