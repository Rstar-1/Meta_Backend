import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { ENV_DIR, ROOT_DIR } from "./ensureDirs";

/** Loads env/<dev|staging|prod>.env (or root .env fallback) without overwriting shell vars. */
export const loadEnvFile = (): string => {
  const envType = process.env.NODE_ENV ?? "development";
  const fileName =
    envType === "development" ? "dev.env" : envType === "staging" ? "staging.env" : "prod.env";
  const envPath = path.resolve(ENV_DIR, fileName);
  const rootEnvPath = path.resolve(ROOT_DIR, ".env");
  const resolvedPath = fs.existsSync(envPath)
    ? envPath
    : fs.existsSync(rootEnvPath)
      ? rootEnvPath
      : null;

  if (resolvedPath) {
    const result = dotenv.config({ path: resolvedPath, override: false, quiet: true });
    if (result.error) {
      console.warn(`⚠️ Could not load env file from ${resolvedPath}: ${result.error.message}`);
    }
  }
  return envType;
};
