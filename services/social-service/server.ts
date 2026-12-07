import type { Server } from "http";
import mongoose from "mongoose";
import { registerDomainEventListeners } from "../../shared/events";
import { logger } from "../../shared/utils";
import app from "./src/app";
import { connectDB } from "./src/config/db";
import { SERVICE_ENV } from "./src/config/env";
import { processScheduledSocialPosts } from "./src/modules/social/social.service";

let server: Server | undefined;
let schedulerTimer: NodeJS.Timeout | undefined;

const start = async (): Promise<void> => {
  try {
    await connectDB();
  } catch (error) {
    logger.warn(
      `⚠️ ${SERVICE_ENV.SERVICE_NAME} running without MongoDB (${error instanceof Error ? error.message : String(error)})`
    );
  }

  registerDomainEventListeners();

  server = app.listen(SERVICE_ENV.PORT, () => {
    logger.info(`🚀 ${SERVICE_ENV.SERVICE_NAME} running on port ${SERVICE_ENV.PORT} [${SERVICE_ENV.NODE_ENV}]`);
  });

  schedulerTimer = setInterval(() => {
    void processScheduledSocialPosts().catch((err) =>
      logger.error(`[SOCIAL SCHEDULER ERROR] ${err instanceof Error ? err.message : String(err)}`)
    );
  }, 60_000);
  schedulerTimer.unref();

  server.on("error", (err) => {
    logger.error(`❌ ${SERVICE_ENV.SERVICE_NAME} error: ${err.message}`);
    process.exit(1);
  });
};

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  logger.info(`🛑 ${SERVICE_ENV.SERVICE_NAME} ${signal} received`);
  try {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
    }
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server!.close((err) => (err ? reject(err) : resolve()))
      );
    }
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.disconnected) {
      await mongoose.connection.close();
    }
    process.exit(0);
  } catch (error) {
    logger.error(`❌ Shutdown error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
};

process.on("SIGINT", (signal) => void shutdown(signal));
process.on("SIGTERM", (signal) => void shutdown(signal));

void start();
