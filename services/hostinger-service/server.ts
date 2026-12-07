import type { Server } from "http";
import { logger } from "../../shared/utils";
import app from "./src/app";
import { SERVICE_ENV } from "./src/config/env";

let server: Server | undefined;

const start = (): void => {
  server = app.listen(SERVICE_ENV.PORT, () => {
    logger.info(`🚀 ${SERVICE_ENV.SERVICE_NAME} running on port ${SERVICE_ENV.PORT} [${SERVICE_ENV.NODE_ENV}]`);
  });

  server.on("error", (err) => {
    logger.error(`❌ ${SERVICE_ENV.SERVICE_NAME} error: ${err.message}`);
    process.exit(1);
  });
};

const shutdown = (signal: NodeJS.Signals): void => {
  logger.info(`🛑 ${SERVICE_ENV.SERVICE_NAME} ${signal} received`);
  if (server) {
    server.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on("SIGINT", (signal) => void shutdown(signal));
process.on("SIGTERM", (signal) => void shutdown(signal));

start();
