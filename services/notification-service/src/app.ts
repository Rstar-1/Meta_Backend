import express from "express";
import mongoose from "mongoose";
import { errorMiddleware, notFoundMiddleware } from "../../../shared/middlewares";
import { configureApp } from "../../../shared/utils";
import apiRoutes from "./routes";

const app = express();
configureApp(app);

app.get("/", (_req, res) => {
  res.json({ success: true, service: "notification-service", message: "Notification service running 🚀" });
});

app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  res.json({
    success: true,
    service: "notification-service",
    status: dbReady ? "ok" : "degraded",
    database: dbReady ? "connected" : "disconnected",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", apiRoutes);
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
