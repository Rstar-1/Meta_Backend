import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "hr-service",
  PORT: ENV.HR_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
