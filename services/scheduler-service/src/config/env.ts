import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "scheduler-service",
  PORT: ENV.SCHEDULER_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
