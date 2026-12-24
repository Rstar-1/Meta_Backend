import type { CorsOptions } from "cors";

const parseAllowedOrigins = (): CorsOptions["origin"] => {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw || raw === "*") return true;
  const list = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length > 0 ? list : true;
};

export const corsOptions: CorsOptions = {
  origin: parseAllowedOrigins(),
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
