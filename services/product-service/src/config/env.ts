import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "product-service",
  PORT: ENV.PRODUCT_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
