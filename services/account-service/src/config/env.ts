import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "account-service",
  PORT: ENV.ACCOUNT_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
