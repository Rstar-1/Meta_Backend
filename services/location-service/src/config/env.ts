import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "location-service",
  PORT: ENV.LOCATION_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
