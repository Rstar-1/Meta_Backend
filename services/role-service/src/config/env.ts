import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "role-service",
  PORT: ENV.ROLE_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
