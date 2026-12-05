import fs from "fs";
import path from "path";

const resolveWorkspaceRoot = (): string => {
  let current = process.cwd();
  while (current && current !== path.parse(current).root) {
    const hasEnvOrShared =
      fs.existsSync(path.join(current, "shared")) ||
      fs.existsSync(path.join(current, "env"));
    const hasServicesOrGateway =
      fs.existsSync(path.join(current, "services")) ||
      fs.existsSync(path.join(current, "gateway"));
    if (hasEnvOrShared && hasServicesOrGateway) {
      return current;
    }
    current = path.dirname(current);
  }
  return process.cwd();
};

export const ROOT_DIR = resolveWorkspaceRoot();
export const ENV_DIR = path.join(ROOT_DIR, "env");
export const LOGS_DIR = path.join(ROOT_DIR, "logs");
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(ROOT_DIR, "uploads");

/** Ensures shared runtime directories (logs, uploads) exist. */
export const ensureDirs = (): void => {
  for (const dir of [LOGS_DIR, UPLOADS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
};
