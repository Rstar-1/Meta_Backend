import mongoose from "mongoose";
import { ENV } from "./env";

const parsePoolSize = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

export const connectDB = async (): Promise<void> => {
  const useTls =
    ENV.DATABASE.startsWith("mongodb+srv://") ||
    /[?&](tls|ssl)=true/i.test(ENV.DATABASE);

  await mongoose.connect(ENV.DATABASE, {
    autoIndex: true,
    maxPoolSize: parsePoolSize(process.env.DB_MAX_POOL_SIZE, 10),
    serverSelectionTimeoutMS: 10000,
    ...(useTls ? { tls: true, tlsAllowInvalidCertificates: true } : {}),
  });
  console.log("✅ MongoDB connected");
};
