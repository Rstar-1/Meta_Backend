import http from "http";
import https from "https";
import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../../shared/constants";
import { logger } from "../../../shared/utils/logger";

/** Streams incoming HTTP requests (JSON, form-data, multipart uploads) directly to a target microservice. */
export const createProxy = (target: string) => {
  const targetUrl = new URL(target);
  const transport = targetUrl.protocol === "https:" ? https : http;

  return (req: Request, res: Response, _next: NextFunction): void => {
    const forwardPath = req.originalUrl || req.url || "/";
    const headers: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: targetUrl.host,
      "x-forwarded-host": req.headers.host || "",
      "x-forwarded-proto": req.protocol,
      ...(req.ip ? { "x-forwarded-for": req.ip } : {}),
      ...(req.requestId ? { "x-request-id": req.requestId } : {}),
    };

    const proxyReq = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (targetUrl.protocol === "https:" ? 443 : 80),
        path: forwardPath,
        method: req.method,
        headers,
        timeout: 60000,
      },
      (proxyRes) => {
        if (!res.headersSent) {
          res.writeHead(proxyRes.statusCode || HTTP_STATUS.OK, proxyRes.headers);
        }
        proxyRes.pipe(res);
      }
    );

    proxyReq.on("timeout", () => {
      proxyReq.destroy(new Error(`Upstream timeout for ${target}${forwardPath}`));
    });

    proxyReq.on("error", (err: Error) => {
      logger.error(`[GATEWAY PROXY ERROR] ${req.method} ${forwardPath} -> ${target}: ${err.message}`);
      if (!res.headersSent) {
        res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json({
          success: false,
          message: "Upstream service unavailable",
          error: err.message,
        });
      }
    });

    req.on("aborted", () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  };
};
