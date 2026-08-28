import express from "express";
import mainRoutes from "./routes/index.js";
import { middleware, utils, constants } from "../../../shared/index.js";
const { statusCodes } = constants;

const app = express();

/* CONFIGURE APP */
utils.configureApp(app);

/* RATE LIMIT */
app.use(middleware.rateLimiter);

import path from "path";

const uploadDir = path.join(process.cwd(), "uploads");
app.use("/uploads", express.static(uploadDir));

/* BASE ROUTE */
app.use("/api", mainRoutes);

/* ROOT */
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Blog Service Running 🚀",
  });
});

/* HEALTH */
app.get("/health", (req, res) => {
  res.json({
    success: true,
    service: "blog-service",
  });
});

/* 404 */
app.use((req, res) => {
  res.status(statusCodes.HTTP_STATUS.NOT_FOUND).json({
    success: false,
    message: "Route not found",
  });
});

/* ERROR HANDLER */
app.use(middleware.errorMiddleware);

export default app;
