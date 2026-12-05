import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

/** Propagates an incoming X-Request-Id header or generates a UUID v4 per request. */
export const requestIdMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.header("x-request-id")?.trim();
  const requestId = incoming || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
};
