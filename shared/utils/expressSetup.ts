import cors from "cors";
import express, { type Express } from "express";
import morgan from "morgan";
import { corsOptions } from "../config/cors";
import { securityMiddleware } from "../config/security";
import { rateLimiter } from "../middlewares/rateLimit.middleware";
import { requestIdMiddleware } from "../middlewares/requestId.middleware";
import { notificationAuditMiddleware } from "../middlewares/notification.middleware";
import { resolveBase64Images } from "../middlewares/upload.middleware";
import { accessLogStream } from "./logger";

/** Applies standard security, CORS, parsers, logging, and rate limiting to a microservice Express app. */
export const configureApp = (app: Express): void => {
  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);
  app.use(securityMiddleware);
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));
  app.use(express.text({ type: "text/plain", limit: "50mb" }));
  app.use(resolveBase64Images);
  app.use(morgan("dev"));
  app.use(morgan("combined", { stream: accessLogStream }));
  app.use(rateLimiter);
  app.use(notificationAuditMiddleware);
};
