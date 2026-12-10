import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "notification-service",
  PORT: ENV.NOTIFICATION_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
