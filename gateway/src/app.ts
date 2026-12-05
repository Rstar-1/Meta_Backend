import cors from "cors";
import express from "express";
import { corsOptions } from "../../shared/config/cors";
import { securityMiddleware } from "../../shared/config/security";
import { errorMiddleware, notFoundMiddleware, rateLimiter } from "../../shared/middlewares";
import { UPLOADS_DIR, ensureDirs } from "../../shared/utils/ensureDirs";
import { accessLoggerMiddleware, loggerMiddleware } from "./middlewares/logger.middleware";
import { requestId } from "./middlewares/requestId.middleware";
import routes from "./routes";

ensureDirs();

const app = express();

app.set("trust proxy", 1);

/* Request Context, Security, Logging & Rate Limiting (no body parser before proxy streaming) */
app.use(requestId);
app.use(securityMiddleware);
app.use(cors(corsOptions));
app.use(loggerMiddleware);
app.use(accessLoggerMiddleware);
app.use(rateLimiter);

/* Static Uploads */
app.use("/uploads", express.static(UPLOADS_DIR));

/* Health & Proxy Routes */
app.use("/", routes);

/* 404 & Error Handlers */
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
