import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "user-service",
  PORT: ENV.USER_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
