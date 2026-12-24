import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const services = [
  { name: "ROLE:8001", entry: path.join(rootDir, "dist/services/role-service/server.js") },
  { name: "AUTH:8002", entry: path.join(rootDir, "dist/services/auth-service/server.js") },
  { name: "USER:8003", entry: path.join(rootDir, "dist/services/user-service/server.js") },
  { name: "LEADS:8004", entry: path.join(rootDir, "dist/services/leads-service/server.js") },
  { name: "BUILDER:8017", entry: path.join(rootDir, "dist/services/builder-service/server.js") },
  { name: "PROJECT:8007", entry: path.join(rootDir, "dist/services/project-service/server.js") },
  { name: "SOCIAL:8009", entry: path.join(rootDir, "dist/services/social-service/server.js") },
  { name: "BLOG:8010", entry: path.join(rootDir, "dist/services/blog-service/server.js") },
  { name: "PRODUCT:8011", entry: path.join(rootDir, "dist/services/product-service/server.js") },
  { name: "SEO:8012", entry: path.join(rootDir, "dist/services/seo-service/server.js") },
  { name: "LOCATION:8013", entry: path.join(rootDir, "dist/services/location-service/server.js") },
  { name: "NOTIFICATION:8014", entry: path.join(rootDir, "dist/services/notification-service/server.js") },
  { name: "SCHEDULER:8015", entry: path.join(rootDir, "dist/services/scheduler-service/server.js") },
  { name: "HR:8016", entry: path.join(rootDir, "dist/services/hr-service/server.js") },
  { name: "ACCOUNT:8018", entry: path.join(rootDir, "dist/services/account-service/server.js") },
  { name: "CMS:8019", entry: path.join(rootDir, "dist/services/cms-service/server.js") },
  { name: "GATEWAY:5000", entry: path.join(rootDir, "dist/gateway/server.js") },
];

const children = new Map();
let shuttingDown = false;
let shutdownCode = 0;

const pipeLogs = (stream, label, writeFn) => {
  if (!stream) return;
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) writeFn(`[${label}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) writeFn(`[${label}] ${buffer}\n`);
  });
};

const shutdown = (exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  shutdownCode = exitCode;
  if (children.size === 0) {
    process.exit(shutdownCode);
    return;
  }
  for (const child of children.values()) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  setTimeout(() => process.exit(shutdownCode), 3500).unref();
};

for (const svc of services) {
  const child = spawn(process.execPath, [svc.entry], {
    cwd: rootDir,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.set(svc.name, child);

  pipeLogs(child.stdout, svc.name, (msg) => process.stdout.write(msg));
  pipeLogs(child.stderr, svc.name, (msg) => process.stderr.write(msg));

  child.on("exit", (code, signal) => {
    children.delete(svc.name);
    if (!shuttingDown) {
      console.error(`[${svc.name}] exited unexpectedly (code=${code}, signal=${signal})`);
      shutdown(code ?? 1);
    } else if (children.size === 0) {
      process.exit(shutdownCode);
    }
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
