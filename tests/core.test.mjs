import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { createRequire } from "node:module";

process.env.DATABASE ||= "mongodb://localhost:27017/ecom";
process.env.JWT_SECRET ||= "test-jwt-secret";

const require = createRequire(import.meta.url);
const shared = require("../dist/shared/index.js");
const { requestIdMiddleware } = require("../dist/shared/middlewares/requestId.middleware.js");
const { DOMAIN_EVENTS, eventBus } = require("../dist/shared/events/eventBus.js");
const { cache } = require("../dist/shared/utils/cache.js");
const { GATEWAY_ENV } = require("../dist/gateway/src/config/env.js");
const { SERVICES } = require("../dist/gateway/src/config/services.config.js");
const { createProxy } = require("../dist/gateway/src/utils/proxy.js");
const { getLogs, getLogFiles } = require("../dist/services/logs-service/src/modules/logs/logs.service.js");

test("shared exports expected models and excludes removed domain models", () => {
  assert.ok(shared.models.Role);
  assert.ok(shared.models.User);
  assert.ok(shared.models.Otp);
  assert.ok(shared.models.Lead);

  assert.equal(shared.models.Blog, undefined);
  assert.equal(shared.models.BlogCategory, undefined);
  assert.equal(shared.models.Product, undefined);
  assert.equal(shared.models.ProductCategory, undefined);
  assert.equal(shared.models.SEO, undefined);
  assert.equal(shared.models.CMS, undefined);
});

test("gateway and microservice ports are configured correctly", () => {
  assert.equal(GATEWAY_ENV.PORT, 5000);
  assert.equal(SERVICES.role.port, 8001);
  assert.equal(SERVICES.auth.port, 8002);
  assert.equal(SERVICES.user.port, 8003);
  assert.equal(SERVICES.leads.port, 8004);
  assert.equal(SERVICES.logs.port, 8005);
  assert.match(SERVICES.role.url, /:8001$/);
  assert.match(SERVICES.auth.url, /:8002$/);
  assert.match(SERVICES.user.url, /:8003$/);
  assert.match(SERVICES.leads.url, /:8004$/);
  assert.match(SERVICES.logs.url, /:8005$/);
});

test("requestIdMiddleware generates and propagates X-Request-Id", () => {
  const headers = {};
  const req = { header: () => undefined };
  const res = { setHeader: (k, v) => { headers[k] = v; } };
  let nextCalled = false;

  requestIdMiddleware(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.ok(typeof req.requestId === "string" && req.requestId.length > 0);
  assert.equal(headers["X-Request-Id"], req.requestId);

  const customHeaders = {};
  const customReq = { header: (name) => (name === "x-request-id" ? "req-123" : undefined) };
  const customRes = { setHeader: (k, v) => { customHeaders[k] = v; } };
  requestIdMiddleware(customReq, customRes, () => {});
  assert.equal(customReq.requestId, "req-123");
  assert.equal(customHeaders["X-Request-Id"], "req-123");
});

test("eventBus publishes structured domain events", () => {
  let received = null;
  const listener = (payload) => { received = payload; };
  eventBus.once(DOMAIN_EVENTS.LEAD_CREATED, listener);

  eventBus.publish(DOMAIN_EVENTS.LEAD_CREATED, { entityId: "LED-001", metadata: { category: "enquiry" } });
  assert.ok(received);
  assert.equal(received.event, DOMAIN_EVENTS.LEAD_CREATED);
  assert.equal(received.entityId, "LED-001");
  assert.deepEqual(received.metadata, { category: "enquiry" });
  assert.ok(typeof received.timestamp === "string");
});

test("cache stores and invalidates namespaced keys", () => {
  cache.clear();
  const key = cache.makeKey("leads", { page: 1, search: "test" });
  cache.set(key, { total: 2 }, 30);
  assert.deepEqual(cache.get(key), { total: 2 });

  cache.invalidate("leads");
  assert.equal(cache.get(key), undefined);
});

test("gateway createProxy forwards method, path, headers, and body and handles errors", async (t) => {
  let capturedOptions = null;
  let capturedBody = "";

  t.mock.method(http, "request", (options, cb) => {
    capturedOptions = options;
    const proxyReq = new PassThrough();
    const chunks = [];
    proxyReq.on("data", (chunk) => chunks.push(chunk));
    proxyReq.on("finish", () => {
      capturedBody = Buffer.concat(chunks).toString("utf8");
      const proxyRes = new PassThrough();
      proxyRes.statusCode = 200;
      proxyRes.headers = { "content-type": "application/json" };
      cb(proxyRes);
      proxyRes.end(JSON.stringify({ ok: true }));
    });
    return proxyReq;
  });

  const proxy = createProxy("http://localhost:8001");
  const req = new PassThrough();
  req.method = "POST";
  req.originalUrl = "/api/roles?page=1";
  req.protocol = "http";
  req.ip = "127.0.0.1";
  req.requestId = "trace-abc";
  req.headers = { host: "localhost:5000", "content-type": "application/json" };

  const res = new PassThrough();
  res.headersSent = false;
  let statusCode = 0;
  let responseHeaders = {};
  const outChunks = [];
  res.writeHead = (code, headers) => {
    statusCode = code;
    responseHeaders = headers;
    res.headersSent = true;
  };
  res.on("data", (c) => outChunks.push(c));

  await new Promise((resolve) => {
    res.on("finish", resolve);
    proxy(req, res, () => {});
    req.end(JSON.stringify({ rolename: "supervisor" }));
  });

  assert.equal(statusCode, 200);
  assert.equal(responseHeaders["content-type"], "application/json");
  assert.equal(capturedOptions.hostname, "localhost");
  assert.equal(capturedOptions.port, "8001");
  assert.equal(capturedOptions.path, "/api/roles?page=1");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers["x-request-id"], "trace-abc");
  assert.deepEqual(JSON.parse(capturedBody), { rolename: "supervisor" });
  assert.deepEqual(JSON.parse(Buffer.concat(outChunks).toString("utf8")), { ok: true });
});

test("logs.service reads, parses, filters, and lists app, error, and access logs", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meta-logs-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "app.log"),
      "[INFO] 2026-12-05T07:00:00.000Z: Server started\n[ERROR] 2026-12-05T07:01:00.000Z: Database timeout\n"
    );
    fs.writeFileSync(
      path.join(tmpDir, "error.log"),
      "[ERROR] 2026-12-05T07:01:00.000Z: Database timeout\n"
    );
    fs.writeFileSync(
      path.join(tmpDir, "access.log"),
      '127.0.0.1 - - [05/Dec/2026:07:02:00 +0000] "GET /api/leads HTTP/1.1" 200 123\n'
    );

    const files = getLogFiles(tmpDir);
    assert.equal(files.length, 3);
    assert.ok(files.every((f) => f.exists === true && f.sizeBytes > 0));

    const appLogs = getLogs({ type: "app", level: "ERROR", order: "desc" }, tmpDir);
    assert.equal(appLogs.returned, 1);
    assert.equal(appLogs.logs[0].level, "ERROR");
    assert.equal(appLogs.logs[0].timestamp, "2026-12-05T07:01:00.000Z");
    assert.equal(appLogs.logs[0].message, "Database timeout");

    const allLogs = getLogs({ type: "all", search: "/api/leads" }, tmpDir);
    assert.equal(allLogs.returned, 1);
    assert.equal(allLogs.logs[0].type, "access");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
