import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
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
const hostingerService = require("../dist/services/builder-service/src/modules/hostinger/hostinger.service.js");
const githubService = require("../dist/services/builder-service/src/modules/github/github.service.js");
const youtubeService = require("../dist/services/social-service/src/modules/social/youtube.service.js");
const facebookService = require("../dist/services/social-service/src/modules/social/facebook.service.js");
const instagramService = require("../dist/services/social-service/src/modules/social/instagram.service.js");
const socialService = require("../dist/services/social-service/src/modules/social/social.service.js");
const authService = require("../dist/services/auth-service/src/modules/auth/auth.service.js");
const userService = require("../dist/services/user-service/src/modules/users/user.service.js");
const { computeReadTime } = require("../dist/services/blog-service/src/modules/blogs/blog.service.js");
const reviewService = require("../dist/services/product-service/src/modules/reviews/review.service.js");
const githubMedia = require("../dist/shared/integrations/github/github.service.js");
const roleSeed = require("../dist/shared/seeds/role.seed.js");
const pagination = require("../dist/shared/utils/pagination.js");
const csvUtils = require("../dist/shared/utils/csv.js");
const leadService = require("../dist/services/leads-service/src/modules/leads/lead.service.js");
const productService = require("../dist/services/product-service/src/modules/products/product.service.js");
const notificationService = require("../dist/services/notification-service/src/modules/notifications/notification.service.js");

test("shared exports expected models including Ecom_api catalog, blog, and SEO models", () => {
  assert.ok(shared.models.Role);
  assert.ok(shared.models.User);
  assert.ok(shared.models.Otp);
  assert.ok(shared.models.Lead);
  assert.ok(shared.models.Project);
  assert.ok(shared.models.SocialPost);
  assert.ok(shared.models.SocialConnection);
  assert.ok(shared.models.Blog);
  assert.ok(shared.models.BlogCategory);
  assert.ok(shared.models.Product);
  assert.ok(shared.models.ProductCategory);
  assert.ok(shared.models.SEO);

  assert.equal(shared.models.CMS, undefined);
});

test("gateway and microservice ports are configured correctly", () => {
  assert.equal(GATEWAY_ENV.PORT, 5000);
  assert.equal(SERVICES.role.port, 8001);
  assert.equal(SERVICES.auth.port, 8002);
  assert.equal(SERVICES.user.port, 8003);
  assert.equal(SERVICES.leads.port, 8004);
  assert.equal(SERVICES.builder.port, 8017);
  assert.equal(SERVICES.project.port, 8007);
  assert.equal(SERVICES.social.port, 8009);
  assert.equal(SERVICES.blog.port, 8010);
  assert.equal(SERVICES.product.port, 8011);
  assert.equal(SERVICES.seo.port, 8012);
  assert.match(SERVICES.role.url, /:8001$/);
  assert.match(SERVICES.auth.url, /:8002$/);
  assert.match(SERVICES.user.url, /:8003$/);
  assert.match(SERVICES.leads.url, /:8004$/);
  assert.match(SERVICES.builder.url, /:8017$/);
  assert.match(SERVICES.project.url, /:8007$/);
  assert.match(SERVICES.social.url, /:8009$/);
  assert.match(SERVICES.blog.url, /:8010$/);
  assert.match(SERVICES.product.url, /:8011$/);
  assert.match(SERVICES.seo.url, /:8012$/);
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

test("social-service youtube, facebook, and instagram services build OAuth URLs, fetch content, and aggregate analytics", async (t) => {
  const creds = {
    youtubeClientId: "yt_client_1",
    youtubeRedirectUri: "http://localhost:5000/api/social/youtube/oauth/callback",
    youtubeToken: "yt_tok_123",
    metaAppId: "meta_app_1",
    metaRedirectUri: "http://localhost:5000/api/social/facebook/oauth/callback",
    facebookPageId: "fb_page_1",
    facebookToken: "fb_tok_123",
    instagramAccountId: "ig_acc_1",
    instagramToken: "ig_tok_123",
  };

  assert.match(youtubeService.getYoutubeOAuthUrl(creds), /accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  assert.match(youtubeService.getYoutubeOAuthUrl(creds), /youtube\.upload/);
  assert.match(facebookService.getFacebookOAuthUrl(creds), /facebook\.com\/v27\.0\/dialog\/oauth/);
  assert.match(instagramService.getInstagramOAuthUrl(creds), /instagram_content_publish/);

  let fbFieldsParam = "";
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    if (u.includes("/fb_page_1/posts")) {
      fbFieldsParam = new URL(u).searchParams.get("fields") || "";
    }
    if (u.includes("googleapis.com/youtube/v3/channels")) {
      return new Response(
        JSON.stringify({
          items: [{ id: "ch_1", snippet: { title: "Demo Channel" }, statistics: { viewCount: "1200", subscriberCount: "50", videoCount: "1" }, contentDetails: { relatedPlaylists: { uploads: "uu_1" } } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("googleapis.com/youtube/v3/playlistItems")) {
      return new Response(JSON.stringify({ items: [{ contentDetails: { videoId: "vid_1" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("googleapis.com/youtube/v3/videos")) {
      return new Response(
        JSON.stringify({
          items: [{ id: "vid_1", snippet: { title: "Launch #Shorts", description: "Short clip", publishedAt: "2026-12-07T00:00:00Z" }, statistics: { viewCount: "1200", likeCount: "40", commentCount: "5" } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("youtubeanalytics.googleapis.com")) {
      return new Response(JSON.stringify({ rows: [["2026-12-07", 300, 12, 2, 4]] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/fb_page_1/posts")) {
      return new Response(
        JSON.stringify({
          data: [{ id: "fb_p1", message: "Hello FB", likes: { summary: { total_count: 10 } }, comments: { summary: { total_count: 2 }, data: [] }, shares: { count: 3 } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/fb_page_1/insights")) {
      return new Response(
        JSON.stringify({ data: [{ name: "page_views_total", values: [{ value: 500 }] }, { name: "page_post_engagements", values: [{ value: 420 }] }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/ig_acc_1/media")) {
      return new Response(
        JSON.stringify({ data: [{ id: "ig_m1", caption: "New Reel", media_type: "REELS", like_count: 25, comments_count: 4 }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/ig_acc_1/insights")) {
      if (u.includes("metric_type=total_value")) {
        return new Response(
          JSON.stringify({
            data: [
              { name: "views", total_value: { value: 950 } },
              { name: "total_interactions", total_value: { value: 120 } },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ data: [{ name: "reach", values: [{ value: 800 }] }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ id: "ok" }), { status: 200, headers: { "content-type": "application/json" } });
  });

  const yt = await youtubeService.fetchAnalytics(creds);
  assert.equal(yt.analyticsApiSupported, true);
  assert.equal(yt.metrics.views, 1200);
  assert.equal(yt.metrics.shares, 4);

  const fb = await facebookService.fetchInsights(creds);
  assert.equal(fb.metrics.views, 500);
  assert.equal(fb.metrics.engagement, 420);
  assert.equal(fb.metrics.shares, 3);
  assert.ok(fbFieldsParam.includes("comments.summary(true).limit(5)"));
  assert.equal(fbFieldsParam.includes(",comments.limit(5)"), false);

  const ig = await instagramService.fetchInsights(creds);
  assert.equal(ig.metrics.reach, 800);
  assert.equal(ig.metrics.views, 950);
  assert.equal(ig.metrics.engagement, 120);
  assert.equal(ig.metrics.likes, 25);

  const ai = await socialService.generateAiContent({
    platform: "instagram",
    contentType: "reel",
    prompt: "Launch our new summer collection",
    tone: "Playful & Bold",
  });
  assert.ok(ai.title);
  assert.ok(ai.caption.includes("Launch our new summer collection"));
  assert.ok(Array.isArray(ai.hashtags) && ai.hashtags.length > 0);
});

test("social-service resolves YouTube and Meta credentials from project-service instead of dev.env", async (t) => {
  process.env.YOUTUBE_ACCESS_TOKEN = "env_yt_ignored";
  process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "env_fb_ignored";
  process.env.INSTAGRAM_ACCESS_TOKEN = "env_ig_ignored";

  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("/api/projects/internal/credentials/socialmedia")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-003",
            projectTitle: "Brand Social Channels",
            type: "socialmedia",
            specs: {
              YOUTUBE_ACCESS_TOKEN: "proj_yt_tok",
              YOUTUBE_CHANNEL_ID: "UC_123",
              FACEBOOK_PAGE_ID: "FB_123",
              FACEBOOK_PAGE_ACCESS_TOKEN: "proj_fb_tok",
              INSTAGRAM_BUSINESS_ACCOUNT_ID: "IG_123",
              INSTAGRAM_ACCESS_TOKEN: "proj_ig_tok",
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
  });

  const status = await socialService.getStatus();
  assert.equal(status.configured, true);
  assert.equal(status.project?.id, "PRJ-003");
  assert.deepEqual(status.platforms, { youtube: true, facebook: true, instagram: true });
});

test("auth-service generates signed Facebook/Instagram OAuth URLs and verifies state", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("/api/projects/internal/credentials/socialmedia")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-META-1",
            type: "socialmedia",
            specs: {
              META_APP_ID: "meta_app_12345",
              META_APP_SECRET: "meta_secret_67890",
              META_GRAPH_VERSION: "v22.0",
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
  });

  const fbAuth = await authService.getOAuthUrl("facebook", {
    redirectUri: "http://localhost:5173/login",
  });
  assert.equal(fbAuth.provider, "facebook");
  assert.match(fbAuth.url, /^https:\/\/www\.facebook\.com\/v22\.0\/dialog\/oauth\?/);
  assert.match(fbAuth.url, /client_id=meta_app_12345/);
  assert.deepEqual(authService.verifyOAuthState(fbAuth.state, "facebook"), {
    projectId: "PRJ-META-1",
  });
  assert.throws(
    () => authService.verifyOAuthState(fbAuth.state, "instagram"),
    /provider mismatch/i
  );

  const igAuth = await authService.getOAuthUrl("instagram", {
    redirectUri: "http://localhost:5173/login",
  });
  assert.equal(igAuth.provider, "instagram");
  assert.match(igAuth.url, /instagram_basic/);
});

test("auth-service oauthLoginCallback exchanges code, fetches Meta profile & pages, and issues JWT", async (t) => {
  const { User, Role } = shared.models;

  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    if (u.includes("/api/projects/internal/credentials/socialmedia")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            projectId: "PRJ-META-1",
            type: "socialmedia",
            specs: {
              META_APP_ID: "meta_app_12345",
              META_APP_SECRET: "meta_secret_67890",
              META_GRAPH_VERSION: "v22.0",
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/oauth/access_token")) {
      return new Response(JSON.stringify({ access_token: "meta_tok_long_abc" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/me/accounts")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "page_99",
              name: "Acme Brand Page",
              access_token: "page_tok_99",
              instagram_business_account: {
                id: "ig_biz_88",
                username: "acmebrand",
                name: "Acme IG",
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/me?")) {
      return new Response(
        JSON.stringify({
          id: "meta_user_77",
          name: "Raj Shetye",
          email: "raj@example.com",
          picture: { data: { url: "https://cdn.example.com/avatar.jpg" } },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
  });

  const fakeUserDoc = {
    _id: { toString: () => "67f1a2b3c4d5e6f7a8b9c0d1" },
    id: "USER-007",
    fullname: "Raj Shetye",
    email: "raj@example.com",
    role: "admin",
    roleId: "67f1a2b3c4d5e6f7a8b9c0d2",
    isActive: true,
    isOtpVerified: false,
    image: "",
    social: [],
    loginAttempts: 1,
    lastLogin: null,
    markModified: () => {},
    toJSON: () => ({ ...fakeUserDoc }),
    save: async () => fakeUserDoc,
  };

  t.mock.method(User, "findOne", async () => fakeUserDoc);
  t.mock.method(Role, "findOne", async () => ({
    _id: { toString: () => "67f1a2b3c4d5e6f7a8b9c0d2" },
    rolename: "admin",
    name: "admin",
    permissions: ["SOCIAL_VIEW"],
    pages: ["/social"],
  }));

  const state = authService.createOAuthState("facebook", "PRJ-META-1");
  const result = await authService.oauthLoginCallback("facebook", {
    code: "oauth_code_xyz",
    state,
    redirectUri: "http://localhost:5173/login",
  });

  assert.ok(result.token);
  assert.equal(result.user.email, "raj@example.com");
  assert.equal(fakeUserDoc.isOtpVerified, true);
  assert.equal(fakeUserDoc.social.length, 1);
  assert.equal(fakeUserDoc.social[0].metaId, "meta_user_77");
  assert.equal(result.oauth.pagesCount, 1);
  assert.equal(result.oauth.instagramAccountsCount, 1);
});

test("auth-service creates a verified user record for a new Facebook OAuth login", async (t) => {
  const { User, Role } = shared.models;
  const roleId = { toString: () => "67f1a2b3c4d5e6f7a8b9c0d2" };
  const roleDoc = {
    _id: roleId,
    rolename: "customer",
    name: "customer",
    permissions: [],
    pages: [],
  };
  const createdUser = {
    _id: { toString: () => "67f1a2b3c4d5e6f7a8b9c0d1" },
    id: "USER-008",
    fullname: "Facebook Login User",
    email: "facebook@example.com",
    role: "customer",
    roleId,
    isActive: true,
    isOtpVerified: true,
    image: "https://cdn.example.com/avatar.jpg",
    social: [],
    toJSON() {
      return {
        id: this.id,
        fullname: this.fullname,
        email: this.email,
        role: this.role,
        roleId: this.roleId,
        isActive: this.isActive,
        isOtpVerified: this.isOtpVerified,
        image: this.image,
        social: this.social,
      };
    },
  };

  t.mock.method(globalThis, "fetch", async (url) => {
    const u = String(url);
    if (u.includes("/api/projects/internal/credentials/socialmedia")) {
      return new Response(JSON.stringify({
        success: true,
        data: {
          projectId: "PRJ-META-1",
          type: "socialmedia",
          specs: { META_APP_ID: "meta_app_12345", META_APP_SECRET: "meta_secret_67890" },
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.includes("/oauth/access_token")) {
      return new Response(JSON.stringify({ access_token: "meta_tok_long_abc" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/me/accounts")) {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/me?")) {
      return new Response(JSON.stringify({
        id: "meta_user_new",
        name: "Facebook Login User",
        email: "facebook@example.com",
        picture: { data: { url: "https://cdn.example.com/avatar.jpg" } },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  let createdData;
  t.mock.method(User, "findOne", async () => null);
  t.mock.method(User, "create", async (data) => {
    createdData = data;
    return createdUser;
  });
  t.mock.method(Role, "findOne", async () => roleDoc);
  const updateRole = t.mock.method(Role, "updateOne", async () => ({ modifiedCount: 1 }));

  const state = authService.createOAuthState("facebook", "PRJ-META-1");
  const result = await authService.oauthLoginCallback("facebook", {
    code: "oauth_code_new",
    state,
    redirectUri: "http://localhost:5173/login",
  });

  assert.ok(result.token);
  assert.equal(createdData.fullname, "Facebook Login User");
  assert.equal(createdData.email, "facebook@example.com");
  assert.equal(createdData.isOtpVerified, true);
  assert.equal(createdData.social[0].provider, "facebook");
  assert.equal(createdData.social[0].metaId, "meta_user_new");
  assert.equal(createdData.image, "https://cdn.example.com/avatar.jpg");
  assert.equal(updateRole.mock.callCount(), 1);
});

test("user-service user list reflects users created by auth-service immediately", async (t) => {
  const { User } = shared.models;
  let rows = [];
  const query = {
    populate() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => rows,
  };

  t.mock.method(User, "find", () => query);
  t.mock.method(User, "countDocuments", async (filter) => {
    if (filter.isDeleted === true || filter.isActive === false) return 0;
    return rows.length;
  });
  t.mock.method(User, "aggregate", async () => []);

  cache.clear();
  t.after(() => cache.clear());

  const initial = await userService.getUsers();
  assert.equal(initial.users.length, 0);

  rows = [{ id: "USER-008", fullname: "Facebook Login User", isActive: true, isDeleted: false }];
  cache.invalidate("users");
  const refreshed = await userService.getUsers();
  assert.equal(refreshed.users.length, 1);
  assert.equal(refreshed.users[0].id, "USER-008");
});

test("blog-service computes readTime", () => {
  assert.equal(computeReadTime("Short post body"), "1 min read");
  const longText = Array.from({ length: 450 }, () => "word").join(" ");
  assert.equal(computeReadTime(longText), "3 min read");
});

test("youtubeService uploads videos via resumable upload, refreshes 401 token, and maps youtubeSignupRequired away from 401", async (t) => {
  let uploadAttempts = 0;
  let refreshedCallbackToken = "";

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = String(url);
    if (u.includes("uploadType=resumable")) {
      uploadAttempts += 1;
      if (uploadAttempts === 1) {
        return new Response(
          JSON.stringify({
            error: { code: 401, message: "Invalid Credentials", errors: [{ reason: "authError" }] },
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        );
      }
      assert.equal(init?.headers?.Authorization, "Bearer yt_fresh_token");
      return new Response("", {
        status: 200,
        headers: { location: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc123" },
      });
    }
    if (u === "https://oauth2.googleapis.com/token") {
      return new Response(JSON.stringify({ access_token: "yt_fresh_token" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("upload_id=abc123")) {
      return new Response(JSON.stringify({ id: "ytVid999" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  });

  const published = await youtubeService.publishVideoOrShort(
    {
      title: "Demo Short",
      description: "Testing upload",
      mediaUrl: "data:video/mp4;base64,AAAAIGZ0eXBpc29t",
      isShort: true,
    },
    {
      youtubeToken: "yt_stale_token",
      youtubeRefreshToken: "yt_refresh_tok",
      youtubeClientId: "yt_client_id",
      youtubeClientSecret: "yt_client_secret",
      onYoutubeTokenRefreshed: (tok) => {
        refreshedCallbackToken = tok;
      },
    }
  );

  assert.equal(published.externalId, "ytVid999");
  assert.equal(published.externalUrl, "https://www.youtube.com/shorts/ytVid999");
  assert.equal(refreshedCallbackToken, "yt_fresh_token");

  t.mock.method(globalThis, "fetch", async () => {
    return new Response(
      JSON.stringify({
        error: {
          code: 401,
          message: "Unauthorized",
          errors: [{ domain: "youtube.header", reason: "youtubeSignupRequired", message: "Unauthorized" }],
        },
      }),
      { status: 401, headers: { "content-type": "application/json" } }
    );
  });

  await assert.rejects(
    () =>
      youtubeService.publishVideoOrShort(
        {
          title: "No Channel Short",
          mediaUrl: "data:video/mp4;base64,AAAAIGZ0eXBpc29t",
          isShort: true,
        },
        {
          youtubeToken: "yt_valid_token",
          youtubeRefreshToken: "yt_refresh_tok",
          youtubeClientId: "yt_client_id",
          youtubeClientSecret: "yt_client_secret",
        }
      ),
    (err) => err.statusCode === 400 && /does not have a YouTube channel yet/i.test(err.message)
  );
});

test("review.service aggregates, filters, creates, updates, and deletes product and blog reviews", async (t) => {
  const { Product, Blog } = shared.models;
  const vendorOid = "6b178df9f62d219288f93100";

  const productDoc = {
    _id: "6b178df9f62d219288f93101",
    id: "PROD-001",
    productName: "Strip Curtain",
    image: "/img/prod.jpg",
    vendorBy: { _id: vendorOid, fullname: "Vendor One" },
    reviews: [
      {
        _id: "6b178df9f62d219288f93201",
        id: "REV-001",
        comment: "Solid quality",
        rating: 5,
        isActive: true,
        isDeleted: false,
        createdBy: { _id: "6b178df9f62d219288f93102", fullname: "Buyer A" },
        createdAt: new Date("2026-12-10T10:00:00Z"),
      },
    ],
    async populate() { return this; },
    async save() { return this; },
  };

  const blogDoc = {
    _id: "6b178df9f62d219288f93105",
    id: "BLOG-001",
    blogName: "Vinyl Care Guide",
    image: "/img/blog.jpg",
    vendorBy: { _id: vendorOid, fullname: "Vendor One" },
    reviews: [
      {
        _id: "6b178df9f62d219288f93202",
        id: "BREW-001",
        comment: "Helpful guide",
        rating: 4,
        isActive: true,
        isDeleted: false,
        createdBy: { _id: "6b178df9f62d219288f93103", fullname: "Reader B" },
        createdAt: new Date("2026-12-11T10:00:00Z"),
      },
    ],
    async populate() { return this; },
    async save() { return this; },
  };

  t.mock.method(Product, "find", () => ({
    populate() { return this; },
    lean: async () => [productDoc],
  }));
  t.mock.method(Blog, "find", () => ({
    populate() { return this; },
    lean: async () => [blogDoc],
  }));

  const paged = await reviewService.getReviews({ page: "1", limit: "1", isDeleted: "false", vendorBy: vendorOid });
  assert.equal(paged.total, 2);
  assert.equal(paged.reviews.length, 1);
  assert.equal(paged.reviews[0].id, "BREW-001");
  assert.equal(paged.reviews[0].itemName, "Vinyl Care Guide");

  const unpaged = await reviewService.getReviews({ type: "product", vendorBy: vendorOid });
  assert.equal(Array.isArray(unpaged), true);
  assert.equal(unpaged.length, 1);
  assert.equal(unpaged[0].ratingDisplay, "5/5");

  t.mock.method(Product, "findOne", async () => productDoc);
  const created = await reviewService.createReview({
    productId: "PROD-001",
    rating: 4,
    comment: "Fast delivery",
  });
  assert.equal(created.rating, 4);
  assert.equal(created.comment, "Fast delivery");
  assert.equal(productDoc.reviews.length, 2);

  const updated = await reviewService.updateReview(created.id, { rating: 5, comment: "Updated comment" });
  assert.equal(updated.rating, 5);
  assert.equal(updated.comment, "Updated comment");

  const softDeleted = await reviewService.deleteReview(created.id, false);
  assert.equal(softDeleted.permanent, false);
  assert.equal(productDoc.reviews[1].isDeleted, true);

  const hardDeleted = await reviewService.deleteReview(created.id, false);
  assert.equal(hardDeleted.permanent, true);
  assert.equal(productDoc.reviews.length, 1);
});

test("github media helpers parse raw URLs, proxy private GitHub files, and resolve private repo upload URLs", async (t) => {
  const parsedRefsHeads = githubMedia.parseGitHubRawUrl(
    "https://raw.githubusercontent.com/Devop-98/Generic_Image/refs/heads/main/images/avatar.jpg"
  );
  assert.deepEqual(parsedRefsHeads, {
    owner: "Devop-98",
    repo: "Generic_Image",
    branch: "main",
    path: "images/avatar.jpg",
  });

  const parsedSimple = githubMedia.parseGitHubRawUrl(
    "https://raw.githubusercontent.com/Rstar-1/storage/main/barasingha/pic.png"
  );
  assert.deepEqual(parsedSimple, {
    owner: "Rstar-1",
    repo: "storage",
    branch: "main",
    path: "barasingha/pic.png",
  });

  assert.equal(githubMedia.parseGitHubRawUrl("https://evil.example.com/foo.png"), null);

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = String(url);
    if (u.includes("/repos/Devop-98/Generic_Image/contents/images/avatar.jpg")) {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "application/vnd.github.raw+json" },
      });
    }
    if (init?.method === "PUT" && u.includes("/contents/")) {
      return new Response(
        JSON.stringify({
          content: {
            download_url:
              "https://raw.githubusercontent.com/Devop-98/Generic_Image/refs/heads/main/images/test-img.jpg?token=TOK123",
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("", { status: 404 });
  });

  const media = await githubMedia.fetchGitHubMedia({
    owner: "Devop-98",
    repo: "Generic_Image",
    branch: "main",
    path: "images/avatar.jpg",
  });
  assert.ok(media);
  assert.equal(media.contentType, "image/jpeg");
  assert.equal(media.buffer.length, 3);
  assert.equal(
    await githubMedia.fetchGitHubMedia({
      owner: "Devop-98",
      repo: "Generic_Image",
      branch: "main",
      path: "../secret",
    }),
    null
  );

  const uploaded = await githubMedia.uploadBase64ToGitHub("data:image/jpeg;base64,/9j/4AAQ", "avatar");
  assert.equal(
    uploaded,
    "https://raw.githubusercontent.com/Devop-98/Generic_Image/refs/heads/main/images/test-img.jpg?token=TOK123"
  );
});

test("role.seed seeds 6 default roles when collection is empty and skips when non-empty", async (t) => {
  const { Role } = shared.models;
  assert.equal(roleSeed.DEFAULT_ROLES.length, 6);
  assert.deepEqual(
    roleSeed.DEFAULT_ROLES.map((r) => r.id),
    ["ROLE-001", "ROLE-002", "ROLE-003", "ROLE-004", "ROLE-005", "ROLE-006"]
  );

  t.mock.method(Role.collection, "indexes", async () => []);
  let insertedDocs = [];
  let existingCount = 0;
  t.mock.method(Role, "countDocuments", async () => existingCount);
  const insertMock = t.mock.method(Role, "insertMany", async (docs) => {
    insertedDocs = docs;
    return docs;
  });

  await roleSeed.seedInitialRoles();
  assert.equal(insertMock.mock.callCount(), 1);
  assert.equal(insertedDocs.length, 6);
  assert.equal(insertedDocs[0]._id.toString(), "6b13c083afde9a32cc6c1c43");
  assert.equal(insertedDocs[1].rolename, "vendor");
  assert.equal(insertedDocs[5].id, "ROLE-006");

  existingCount = 6;
  await roleSeed.seedInitialRoles();
  assert.equal(insertMock.mock.callCount(), 1);
});

test("cursor pagination preserves limit=all / cap=200, combines $and filters, and skips countDocuments", async (t) => {
  assert.deepEqual(pagination.readPagination({ limit: "all" }, 10, true), {
    isPaginated: false,
    page: 1,
    limit: 1000,
    skip: 0,
  });
  assert.equal(pagination.readPagination({ limit: 500 }, 10, true).limit, 200);
  assert.throws(() => pagination.readCursor("not-an-objectid"), /Invalid lastId cursor/);

  const anchorId = "6b178df9f62d219288f93199";
  const anchorCreatedAt = new Date("2026-12-10T10:00:00.000Z");
  const baseFilter = { isDeleted: false, $or: [{ name: /alice/i }] };
  const cursorClause = pagination.buildCreatedAtCursorFilter(anchorCreatedAt, anchorId);
  pagination.appendAndFilter(baseFilter, cursorClause);
  assert.ok(Array.isArray(baseFilter.$or));
  assert.equal(baseFilter.$and.length, 1);
  assert.deepEqual(Object.keys(baseFilter.$and[0].$or[1]), ["createdAt", "_id"]);

  const { Lead, Product, User, Notification } = shared.models;
  cache.clear();
  t.after(() => cache.clear());

  let capturedLeadFilter = null;
  const leadCountMock = t.mock.method(Lead, "countDocuments", async () => 999);
  t.mock.method(Lead, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: anchorId, createdAt: anchorCreatedAt }) }),
  }));
  t.mock.method(Lead, "find", (f) => {
    capturedLeadFilter = f;
    return {
      populate() { return this; },
      sort() { return this; },
      limit() { return this; },
      lean: async () => [
        { _id: "6b178df9f62d219288f93198", id: "LED-002", createdAt: new Date("2026-12-10T09:00:00Z") },
        { _id: "6b178df9f62d219288f93197", id: "LED-001", createdAt: new Date("2026-12-10T08:00:00Z") },
      ],
    };
  });

  const leadsCursorRes = await leadService.getLeads({ lastId: anchorId, limit: 1, search: "alice" });
  assert.equal(leadCountMock.mock.callCount(), 0);
  assert.equal(leadsCursorRes.leads.length, 1);
  assert.equal(leadsCursorRes.hasMore, true);
  assert.equal(leadsCursorRes.nextCursor, "6b178df9f62d219288f93198");
  assert.ok(Array.isArray(capturedLeadFilter.$or));
  assert.ok(Array.isArray(capturedLeadFilter.$and));

  const prodCountMock = t.mock.method(Product, "countDocuments", async () => 999);
  t.mock.method(Product, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: anchorId, createdAt: anchorCreatedAt }) }),
  }));
  t.mock.method(Product, "find", () => ({
    populate() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{ _id: "6b178df9f62d219288f93198", id: "PROD-002" }],
  }));
  const prodCursorRes = await productService.getProducts({ lastId: anchorId, limit: 10 });
  assert.equal(prodCountMock.mock.callCount(), 0);
  assert.equal(prodCursorRes.hasMore, false);
  assert.equal(prodCursorRes.nextCursor, null);

  const userCountMock = t.mock.method(User, "countDocuments", async () => 999);
  t.mock.method(User, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: anchorId, createdAt: anchorCreatedAt }) }),
  }));
  t.mock.method(User, "find", () => ({
    populate() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{ _id: "6b178df9f62d219288f93198", id: "USER-002" }],
  }));
  const userCursorRes = await userService.getUsers({ lastId: anchorId, limit: 10 });
  assert.equal(userCountMock.mock.callCount(), 0);
  assert.equal(userCursorRes.users.length, 1);

  let notifCountsCalls = 0;
  t.mock.method(Notification, "countDocuments", async () => {
    notifCountsCalls += 1;
    return 3;
  });
  t.mock.method(Notification, "findById", () => ({
    select: () => ({ lean: async () => ({ _id: anchorId, createdAt: anchorCreatedAt }) }),
  }));
  t.mock.method(Notification, "find", () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [{ _id: "6b178df9f62d219288f93198", id: "NTF-001", readBy: [] }],
  }));
  const notifCursorRes = await notificationService.getNotifications(
    { id: "6b178df9f62d219288f93100", role: "admin" },
    { lastId: anchorId, limit: 10 }
  );
  // Only unreadCount runs countDocuments; listFilter countDocuments is skipped in cursor mode.
  assert.equal(notifCountsCalls, 1);
  assert.equal(notifCursorRes.notifications.length, 1);
  assert.equal(notifCursorRes.hasMore, false);
});

test("createStreamingCsvHandler handles backpressure, client disconnect, and mid-stream error destruction", async () => {
  const { EventEmitter } = require("node:events");
  const makeMockRes = () => {
    const res = new EventEmitter();
    res.headers = {};
    res.headersSent = false;
    res.destroyed = false;
    res.writableEnded = false;
    res.chunks = [];
    res.destroyedWith = null;
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.write = (chunk) => {
      res.headersSent = true;
      res.chunks.push(chunk);
      return true;
    };
    res.end = () => { res.writableEnded = true; };
    res.destroy = (err) => {
      res.destroyed = true;
      res.destroyedWith = err;
    };
    return res;
  };

  // 1. Backpressure test
  const bpReq = new EventEmitter();
  bpReq.user = { id: "USER-001", role: "admin" };
  bpReq.query = {};
  const bpRes = makeMockRes();
  let writeCount = 0;
  bpRes.write = (chunk) => {
    bpRes.headersSent = true;
    bpRes.chunks.push(chunk);
    writeCount += 1;
    if (writeCount === 2) {
      queueMicrotask(() => bpRes.emit("drain"));
      return false;
    }
    return true;
  };
  let batchIdx = 0;
  const bpHandler = csvUtils.createStreamingCsvHandler("test.csv", async () => ({
    columns: [{ header: "ID", value: (r) => r.id }],
    batchSize: 1,
    nextBatch: async () => {
      batchIdx += 1;
      if (batchIdx === 1) return { rows: [{ _id: "6b178df9f62d219288f93101", id: "R1" }], lastAnchor: { _id: "6b178df9f62d219288f93101" } };
      if (batchIdx === 2) return { rows: [{ _id: "6b178df9f62d219288f93102", id: "R2" }], lastAnchor: { _id: "6b178df9f62d219288f93102" } };
      return { rows: [] };
    },
  }));
  await bpHandler(bpReq, bpRes, () => {});
  assert.equal(bpRes.writableEnded, true);
  assert.match(bpRes.chunks.join(""), /ID\r\nR1\r\nR2/);

  // 2. Client disconnect stops batching
  const dcReq = new EventEmitter();
  dcReq.user = { id: "USER-001", role: "admin" };
  dcReq.query = {};
  const dcRes = makeMockRes();
  let dcBatches = 0;
  const dcHandler = csvUtils.createStreamingCsvHandler("test.csv", async () => ({
    columns: [{ header: "ID", value: (r) => r.id }],
    batchSize: 1,
    nextBatch: async () => {
      dcBatches += 1;
      if (dcBatches === 1) {
        queueMicrotask(() => dcRes.emit("close"));
        return { rows: [{ _id: "6b178df9f62d219288f93101", id: "R1" }], lastAnchor: { _id: "6b178df9f62d219288f93101" } };
      }
      return { rows: [{ _id: "6b178df9f62d219288f93102", id: "R2" }] };
    },
  }));
  await dcHandler(dcReq, dcRes, () => {});
  assert.equal(dcBatches, 1);
  assert.equal(dcRes.writableEnded, false);

  // 3. Error after headers sent destroys stream rather than calling res.end()
  const errReq = new EventEmitter();
  errReq.user = { id: "USER-001", role: "admin" };
  errReq.query = {};
  const errRes = makeMockRes();
  const errHandler = csvUtils.createStreamingCsvHandler("test.csv", async () => ({
    columns: [{ header: "ID", value: (r) => r.id }],
    nextBatch: async () => {
      throw new Error("DB cursor failed mid-stream");
    },
  }));
  let nextErr = null;
  await errHandler(errReq, errRes, (e) => { nextErr = e; });
  assert.equal(nextErr, null);
  assert.equal(errRes.writableEnded, false);
  assert.equal(errRes.destroyed, true);
  assert.match(errRes.destroyedWith.message, /DB cursor failed mid-stream/);
});

test("user-service website=true query filters by mobile, enforces active/non-deleted, and sanitizes private fields", async (t) => {
  const { User } = shared.models;
  const userApp = require("../dist/services/user-service/src/app.js").default;

  cache.clear();
  t.after(() => cache.clear());

  let capturedFilter = null;
  let capturedSelect = "";
  const query = {
    populate() { return this; },
    select(s) {
      capturedSelect = s;
      return this;
    },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => [
      {
        _id: "6b2364523de1491a4646f43a",
        id: "USER-006",
        fullname: "Virendra Desai",
        mobile: "9820171740",
        documents: { panCard: "secret.pdf" },
        loginAttempts: 2,
        social: [{ provider: "facebook", handle: "virendra", accessToken: "secret_tok", refreshToken: "ref_tok" }],
        isActive: true,
        isDeleted: false,
      },
    ],
  };

  t.mock.method(User, "find", (f) => {
    capturedFilter = f;
    return query;
  });
  t.mock.method(User, "countDocuments", async () => 1);
  t.mock.method(User, "aggregate", async () => []);

  const server = http.createServer(userApp);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const port = server.address().port;

  const requestJson = (path) =>
    new Promise((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${port}${path}`, (res) => {
          let raw = "";
          res.on("data", (chunk) => {
            raw += chunk;
          });
          res.on("end", () => {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          });
        })
        .on("error", reject);
    });

  const privateRes = await requestJson("/api/users?limit=10");
  assert.equal(privateRes.status, 401);

  const webRes = await requestJson("/api/users?website=true&limit=100&isDeleted=false&mobile=9820171740");
  assert.equal(webRes.status, 200);
  const body = webRes.body;
  assert.equal(body.data.users.length, 1);
  assert.equal(body.data.users[0].fullname, "Virendra Desai");
  assert.equal(body.data.users[0].documents, undefined);
  assert.equal(body.data.users[0].loginAttempts, undefined);
  assert.equal(body.data.users[0].social[0].accessToken, undefined);
  assert.equal(body.data.users[0].social[0].refreshToken, undefined);
  assert.equal(body.data.users[0].social[0].handle, "virendra");
  assert.equal(capturedFilter.isDeleted, false);
  assert.equal(capturedFilter.isActive, true);
  assert.ok(Array.isArray(capturedFilter.mobile.$in));
  assert.ok(capturedFilter.mobile.$in.includes("9820171740"));
  assert.equal(capturedSelect, "-documents -loginAttempts");
});
