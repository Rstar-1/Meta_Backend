import { ENV } from "../../../../shared/config/env";

export const SERVICE_ENV = Object.freeze({
  SERVICE_NAME: "blog-service",
  PORT: ENV.BLOG_SERVICE_PORT,
  NODE_ENV: ENV.NODE_ENV,
});
