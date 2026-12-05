import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { ENV_DIR } from "./ensureDirs";

/** Loads env/<dev|staging|prod>.env from the workspace root without overwriting shell vars. */
export const loadEnvFile = (): string => {
  const envType = process.env.NODE_ENV ?? "development";
  const fileName =
    envType === "development" ? "dev.env" : envType === "staging" ? "staging.env" : "prod.env";
  const envPath = path.resolve(ENV_DIR, fileName);

  if (fs.existsSync(envPath)) {
    const result = dotenv.config({ path: envPath, override: false, quiet: true });
    if (result.error) {
      console.warn(`⚠️ Could not load env file from ${envPath}: ${result.error.message}`);
    }
  }
  return envType;
};
