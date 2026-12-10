import type { CorsOptions } from "cors";

export const corsOptions: CorsOptions = {
  origin: true,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Requested-With",
    "Accept",
    "X-Request-Id",
    "X-Hostinger-Token",
    "X-Github-Token",
    "X-Project-Id",
    "X-Youtube-Token",
    "X-Facebook-Token",
    "X-Instagram-Token",
    "X-Skip-Notification",
  ],
  exposedHeaders: ["Content-Range", "X-Content-Range", "X-Request-Id"],
};
