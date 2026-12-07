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

/** Ensures shared runtime directories (logs) exist. */
export const ensureDirs = (): void => {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
};
