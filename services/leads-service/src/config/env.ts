import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "leads-service",
  PORT: ENV.LEADS_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
