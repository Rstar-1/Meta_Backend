import cors from "cors";
import express, { type Express } from "express";
import morgan from "morgan";
import { corsOptions } from "../config/cors";
import { securityMiddleware } from "../config/security";
import { rateLimiter } from "../middlewares/rateLimit.middleware";
import { requestIdMiddleware } from "../middlewares/requestId.middleware";
import { UPLOAD_DIR, resolveBase64Images } from "../middlewares/upload.middleware";
import { accessLogStream } from "./logger";

/** Applies standard security, CORS, parsers, logging, rate limiting, and static uploads to a microservice Express app. */
export const configureApp = (app: Express): void => {
  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);
  app.use(securityMiddleware);
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ extended: true, limit: "25mb" }));
  app.use(resolveBase64Images);
  app.use(morgan("dev"));
  app.use(morgan("combined", { stream: accessLogStream }));
  app.use(rateLimiter);
  app.use("/uploads", express.static(UPLOAD_DIR));
};
