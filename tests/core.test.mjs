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
const { readBulkIds } = require("../dist/shared/utils/helpers.js");
const { GATEWAY_ENV } = require("../dist/gateway/src/config/env.js");
const { SERVICES } = require("../dist/gateway/src/config/services.config.js");
const { createProxy } = require("../dist/gateway/src/utils/proxy.js");
const { getLogs, getLogFiles } = require("../dist/services/logs-service/src/modules/logs/logs.service.js");
const hostingerService = require("../dist/services/hostinger-service/src/modules/hostinger/hostinger.service.js");
const githubService = require("../dist/services/github-service/src/modules/github/github.service.js");

test("shared exports expected models and excludes removed domain models", () => {
  assert.ok(shared.models.Role);
  assert.ok(shared.models.User);
  assert.ok(shared.models.Otp);
  assert.ok(shared.models.Lead);
  assert.ok(shared.models.Project);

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
  assert.equal(SERVICES.hostinger.port, 8006);
  assert.equal(SERVICES.project.port, 8007);
  assert.equal(SERVICES.github.port, 8008);
  assert.match(SERVICES.role.url, /:8001$/);
  assert.match(SERVICES.auth.url, /:8002$/);
  assert.match(SERVICES.user.url, /:8003$/);
  assert.match(SERVICES.leads.url, /:8004$/);
  assert.match(SERVICES.logs.url, /:8005$/);
  assert.match(SERVICES.hostinger.url, /:8006$/);
  assert.match(SERVICES.project.url, /:8007$/);
  assert.match(SERVICES.github.url, /:8008$/);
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

test("readBulkIds parses arrays, alternative keys, JSON strings, CSV, and object items", () => {
  assert.deepEqual(readBulkIds({ ids: ["ROLE-005", "ROLE-006"] }, "roleIds"), ["ROLE-005", "ROLE-006"]);
  assert.deepEqual(readBulkIds({ roleIds: ["ROLE-005", "ROLE-006"] }, "roleIds"), ["ROLE-005", "ROLE-006"]);
  assert.deepEqual(readBulkIds({ selectedIds: '["ROLE-005","ROLE-006"]' }, "roleIds"), ["ROLE-005", "ROLE-006"]);
  assert.deepEqual(readBulkIds({ role_ids: "ROLE-005, ROLE-006" }, "roleIds"), ["ROLE-005", "ROLE-006"]);
  assert.deepEqual(readBulkIds([{ id: "ROLE-005" }, { _id: "65f1a2b3c4d5e6f7a8b9c0d1" }], "roleIds"), [
    "ROLE-005",
    "65f1a2b3c4d5e6f7a8b9c0d1",
  ]);
  assert.deepEqual(readBulkIds({ data: { ids: ["ROLE-005"] } }, "roleIds"), ["ROLE-005"]);
  assert.deepEqual(readBulkIds({ customTargetIds: ["ROLE-005", "ROLE-006"], permanent: true }, "roleIds"), [
    "ROLE-005",
    "ROLE-006",
  ]);
  assert.deepEqual(readBulkIds('{"ids":["ROLE-005"]}', "roleIds"), ["ROLE-005"]);
  assert.throws(() => readBulkIds({}, "roleIds"), /No IDs provided for bulk delete/i);
});

test("hostinger.service aggregates overview and passes Bearer token to Hostinger API", async (t) => {
  const seenAuth = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    seenAuth.push(init?.headers?.Authorization);
    const u = String(url);
    let body = [];
    if (u.includes("/api/hosting/v1/websites")) {
      body = { data: [{ domain: "example.com", website_type: "nodejs", is_enabled: true }] };
    } else if (u.includes("/api/domains/v1/portfolio")) {
      body = [{ domain: "example.com", status: "active", expires_at: "2027-01-01T00:00:00Z" }];
    } else if (u.includes("/api/billing/v1/subscriptions")) {
      body = [{ id: "SUB-1", name: "KVM 1", status: "active", total_price: 1799, currency_code: "USD" }];
    } else if (u.includes("/api/vps/v1/virtual-machines")) {
      body = [{ id: 123, name: "vps-1", state: "running", cpu: 2, ram: 4096, disk: 51200 }];
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const overview = await hostingerService.getOverview("tok_test_123");
  assert.equal(overview.configured, true);
  assert.equal(overview.summary.websitesCount, 1);
  assert.equal(overview.summary.domainsCount, 1);
  assert.equal(overview.summary.activeSubscriptionsCount, 1);
  assert.equal(overview.summary.runningVpsCount, 1);
  assert.ok(seenAuth.every((a) => a === "Bearer tok_test_123"));
});

test("hostinger.service getWebsiteAnalytics returns real-time SSL, CDN, cache, and file telemetry", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    let body = {};
    if (u.includes("/api/hosting/v1/websites")) {
      body = {
        data: [
          {
            domain: "ashmitavinyls.com",
            username: "u705171289",
            order_id: 1009864972,
            is_enabled: true,
            vhost_type: "addon",
          },
        ],
      };
    } else if (u.includes("/ssl/status")) {
      body = { status: "active", provider: "hssl", is_https_redirect_enabled: true };
    } else if (u.includes("/cdn/status")) {
      body = { is_enabled: true };
    } else if (u.includes("/cache/status")) {
      body = { is_enabled: false };
    } else if (u.includes("/subdomains")) {
      body = [];
    } else if (u.includes("/files")) {
      body = {
        items: [
          { name: "robots.txt", path: "robots.txt", type: "file", size_bytes: 486 },
          { name: "llms-full.txt", path: "llms-full.txt", type: "file", size_bytes: 4839 },
        ],
      };
    } else if (u.includes("/api/hosting/v1/orders")) {
      body = { data: [{ id: 1009864972, plan: { name: "hostinger_premium_v3" }, status: "active" }] };
    } else if (u.includes("/resource-usage-metrics")) {
      body = { limits: { memory_bytes: 3221225472, cpu_percent: 200, processes: 80 }, metrics: [] };
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const telemetry = await hostingerService.getWebsiteAnalytics("ashmitavinyls.com", "tok_test_123");
  assert.equal(telemetry.domain, "ashmitavinyls.com");
  assert.equal(telemetry.isLive, true);
  assert.equal(telemetry.analyticsSupported, false);
  assert.equal(telemetry.ssl.status, "active");
  assert.equal(telemetry.cdn.is_enabled, true);
  assert.equal(telemetry.filesSummary.filesCount, 2);
  assert.equal(telemetry.filesSummary.hasRobotsTxt, true);
  assert.equal(telemetry.filesSummary.hasLlmsTxt, true);
  assert.equal(telemetry.order.plan.name, "hostinger_premium_v3");
});

test("github.service aggregates overview, pulls, issues, workflows and repo telemetry", async (t) => {
  const seenAuth = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    seenAuth.push(init?.headers?.Authorization);
    const u = String(url);
    let body = [];
    if (u.includes("/user/repos")) {
      body = [
        {
          id: 1,
          name: "meta-dashboard",
          full_name: "Rstar-1/meta-dashboard",
          owner: { login: "Rstar-1" },
          private: false,
          language: "JavaScript",
          stargazers_count: 5,
          forks_count: 1,
          open_issues_count: 2,
          default_branch: "main",
          updated_at: "2026-12-07T10:00:00Z",
        },
      ];
    } else if (u.includes("/repos/Rstar-1/meta-dashboard/pulls")) {
      body = [{ id: 101, number: 12, title: "Add project workspace", state: "open", user: { login: "Rstar-1" }, updated_at: "2026-12-07T09:00:00Z" }];
    } else if (u.includes("/repos/Rstar-1/meta-dashboard/issues")) {
      body = [
        { id: 201, number: 11, title: "Track bug", state: "open", user: { login: "Rstar-1" }, updated_at: "2026-12-07T08:00:00Z" },
        { id: 202, number: 12, title: "PR duplicate", state: "open", pull_request: { url: "https://api.github.com/..." } },
      ];
    } else if (u.includes("/repos/Rstar-1/meta-dashboard/actions/runs")) {
      body = { total_count: 1, workflow_runs: [{ id: 301, name: "CI Build", head_branch: "main", status: "completed", conclusion: "success", run_number: 42, created_at: "2026-12-07T07:00:00Z" }] };
    } else if (u.includes("/repos/Rstar-1/meta-dashboard/commits")) {
      body = [{ sha: "abcdef1234567", commit: { message: "feat: api", author: { name: "Raj", date: "2026-12-07T06:00:00Z" } } }];
    } else if (u.includes("/repos/Rstar-1/meta-dashboard/branches")) {
      body = [{ name: "main" }];
    } else if (u.includes("/repos/Rstar-1/meta-dashboard")) {
      body = { id: 1, name: "meta-dashboard", full_name: "Rstar-1/meta-dashboard", default_branch: "main", open_issues_count: 1, stargazers_count: 5 };
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const overview = await githubService.getOverview({ owner: "Rstar-1" }, "GITHUB_TOKEN=ghp_test_999");
  assert.equal(overview.configured, true);
  assert.equal(overview.summary.reposCount, 1);
  assert.equal(overview.summary.pullsCount, 1);
  assert.equal(overview.summary.openPullsCount, 1);
  assert.equal(overview.summary.issuesCount, 1);
  assert.equal(overview.summary.workflowsCount, 1);
  assert.equal(overview.pulls[0].repository, "Rstar-1/meta-dashboard");
  assert.ok(seenAuth.every((a) => a === "Bearer ghp_test_999"));

  const details = await githubService.getRepoDetails("Rstar-1", "meta-dashboard", "ghp_test_999");
  assert.equal(details.repository.full_name, "Rstar-1/meta-dashboard");
  assert.equal(details.commits.length, 1);
  assert.equal(details.workflows.length, 1);
  assert.equal(details.branches.length, 1);
});

test("github.service merges user and owner repositories when GITHUB_REPO is omitted", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    if (u.includes("/api/projects/internal/credentials/github")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-002",
            projectTitle: "RSTAR GITHUB",
            type: "github",
            specs: {
              GITHUB_TOKEN: "github_pat_scoped_token",
              GITHUB_OWNER: "Rstar-1",
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/user/repos")) {
      return new Response(
        JSON.stringify([
          { id: 1, name: "storage", full_name: "Rstar-1/storage", owner: { login: "Rstar-1" }, private: true, updated_at: "2026-12-07T10:00:00Z" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/users/Rstar-1/repos")) {
      return new Response(
        JSON.stringify([
          { id: 1, name: "storage", full_name: "Rstar-1/storage", owner: { login: "Rstar-1" }, private: false, updated_at: "2026-12-07T09:00:00Z" },
          { id: 2, name: "Analytics", full_name: "Rstar-1/Analytics", owner: { login: "Rstar-1" }, private: false, updated_at: "2026-12-07T08:00:00Z" },
          { id: 3, name: "Meta_Backend", full_name: "Rstar-1/Meta_Backend", owner: { login: "Rstar-1" }, private: false, updated_at: "2026-12-07T07:00:00Z" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  });

  const overview = await githubService.getOverview();
  assert.equal(overview.owner, "Rstar-1");
  assert.equal(overview.repo, null);
  assert.equal(overview.summary.reposCount, 3);
  assert.equal(overview.repos[0].full_name, "Rstar-1/storage");
  assert.equal(overview.repos[0].private, true);
  assert.deepEqual(
    overview.repos.map((r) => r.name),
    ["storage", "Analytics", "Meta_Backend"]
  );
});

test("hostinger-service and github-service resolve tokens from project-service instead of dev.env", async (t) => {
  process.env.GITHUB_TOKEN = "env_should_not_be_used_gh";
  process.env.GITHUB_OWNER = "env_owner";
  process.env.GITHUB_REPO = "env_repo";
  process.env.HOSTINGER_TOKEN = "env_should_not_be_used_host";

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = String(url);
    if (u.includes("/api/projects/internal/credentials/github")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-002",
            projectTitle: "RSTAR GITHUB",
            type: "github",
            specs: {
              GITHUB_TOKEN: "proj_gh_token_002",
              GITHUB_OWNER: "Rstar-1",
              GITHUB_REPO: "storage",
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/api/projects/internal/credentials/hostinger")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-001",
            projectTitle: "INRA HOSTING V1",
            type: "hostinger",
            specs: { HOSTINGER_TOKEN: "proj_host_token_001" },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("api.github.com")) {
      assert.equal(init?.headers?.Authorization, "Bearer proj_gh_token_002");
      if (u.includes("/user/repos")) {
        return new Response(
          JSON.stringify([{ id: 10, name: "storage", full_name: "Rstar-1/storage", owner: { login: "Rstar-1" }, private: false }]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.includes("developers.hostinger.com")) {
      assert.equal(init?.headers?.Authorization, "Bearer proj_host_token_001");
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  });

  const ghOverview = await githubService.getOverview();
  assert.equal(ghOverview.source, "project-service");
  assert.equal(ghOverview.project?.id, "PRJ-002");
  assert.equal(ghOverview.owner, "Rstar-1");
  assert.equal(ghOverview.repo, "storage");
  assert.equal(ghOverview.repos.length, 1);

  const hostOverview = await hostingerService.getOverview();
  assert.equal(hostOverview.source, "project-service");
  assert.equal(hostOverview.project?.id, "PRJ-001");
});
