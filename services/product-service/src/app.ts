import express from "express";
import mongoose from "mongoose";
import { errorMiddleware, notFoundMiddleware, uploadErrorMiddleware } from "../../../shared/middlewares";
import { configureApp } from "../../../shared/utils";
import apiRoutes from "./routes";

const app = express();
configureApp(app);

app.get("/", (_req, res) => {
  res.json({ success: true, service: "product-service", message: "Product service running 🚀" });
});

app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  res.json({
    success: true,
    service: "product-service",
    status: dbReady ? "ok" : "degraded",
    database: dbReady ? "connected" : "disconnected",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", apiRoutes);
app.use(uploadErrorMiddleware);
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
