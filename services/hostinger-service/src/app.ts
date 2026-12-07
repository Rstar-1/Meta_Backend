import express from "express";
import { errorMiddleware, notFoundMiddleware } from "../../../shared/middlewares";
import { configureApp } from "../../../shared/utils";
import apiRoutes from "./routes";

const app = express();
configureApp(app);

app.get("/", (_req, res) => {
  res.json({ success: true, service: "hostinger-service", message: "Hostinger service running 🚀" });
});

app.get("/health", (_req, res) => {
  res.json({
    success: true,
    service: "hostinger-service",
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api", apiRoutes);
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
