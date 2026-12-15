import cors from "cors";
import express from "express";
import { corsOptions } from "../../shared/config/cors";
import { securityMiddleware } from "../../shared/config/security";
import { errorMiddleware, notFoundMiddleware, rateLimiter } from "../../shared/middlewares";
import { ensureDirs } from "../../shared/utils/ensureDirs";
import { accessLoggerMiddleware, loggerMiddleware } from "./middlewares/logger.middleware";
import { requestId } from "./middlewares/requestId.middleware";
import { broadcastRealtimeEvent, isInternalRealtimeRequest } from "./realtime/socket";
import routes from "./routes";

ensureDirs();

const app = express();

app.set("trust proxy", 1);

/* Internal Real-Time Event Relay (service -> gateway Socket.IO before rate limiter / proxy) */
app.post("/internal/realtime/emit", express.json({ limit: "256kb" }), (req, res) => {
  if (!isInternalRealtimeRequest(req)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  broadcastRealtimeEvent((req.body || {}) as Record<string, unknown>);
  res.json({ success: true });
});

/* Request Context, Security, Logging & Rate Limiting (no body parser before proxy streaming) */
app.use(requestId);
app.use(securityMiddleware);
app.use(cors(corsOptions));
app.use(loggerMiddleware);
app.use(accessLoggerMiddleware);
app.use((req, res, next) => {
  if (req.path.startsWith("/socket.io")) return next();
  return rateLimiter(req, res, next);
});

/* Health & Proxy Routes */
app.use("/", routes);

/* 404 & Error Handlers */
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
