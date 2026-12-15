import type { Server } from "http";
import app from "./src/app";
import { GATEWAY_ENV } from "./src/config/env";
import { logger } from "../shared/utils/logger";
import { initGatewaySocket } from "./src/realtime/socket";

let server: Server | undefined;

const start = (): void => {
  server = app.listen(GATEWAY_ENV.PORT, () => {
    logger.info(`🚀 API Gateway running on port ${GATEWAY_ENV.PORT} [${GATEWAY_ENV.NODE_ENV}]`);
  });
  initGatewaySocket(server);

  server.on("error", (err) => {
    logger.error(`❌ Gateway error: ${err.message}`);
    process.exit(1);
  });
};

const shutdown = (signal: NodeJS.Signals): void => {
  logger.info(`🛑 Gateway ${signal} received`);
  if (server) {
    server.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on("SIGINT", (signal) => shutdown(signal));
process.on("SIGTERM", (signal) => shutdown(signal));

start();
