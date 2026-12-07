import { HTTP_STATUS } from "../../../../../shared/constants";
import { AppError, logger, str } from "../../../../../shared/utils";
import { SERVICE_ENV } from "../../config/env";
import type {
  HostingerDnsUpdateBody,
  HostingerMetricsQuery,
  HostingerSectionResult,
  HostingerWebsitesQuery,
  VpsPowerAction,
} from "./hostinger.types";

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  tokenOverride?: string;
}

const resolveToken = (tokenOverride?: string): string => {
  const token = str(tokenOverride || SERVICE_ENV.HOSTINGER_TOKEN);
  if (!token) {
    throw new AppError(
      "HOSTINGER_TOKEN is not configured in env/dev.env",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }
  return token;
};

const normalizeList = <T = unknown>(payload: unknown): T[] => {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: T[] }).data;
  }
  return [];
};

export const hostingerRequest = async <T = unknown>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> => {
  const token = resolveToken(options.tokenOverride);
  const baseUrl = SERVICE_ENV.HOSTINGER_API_BASE_URL.replace(/\/+$/, "");
  const url = new URL(`${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`);

  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const response = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!response.ok) {
    const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as {
      message?: string;
      error?: string;
    };
    const msg = errObj.message || errObj.error || `Hostinger API error (${response.status})`;
    logger.error(`[HOSTINGER API ERROR] ${options.method ?? "GET"} ${endpoint} -> ${response.status}: ${msg}`);
    throw new AppError(msg, response.status);
  }

  return parsed as T;
};

const safeSection = async <T>(
  fn: () => Promise<T>,
  fallback: T
): Promise<HostingerSectionResult<T>> => {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      data: fallback,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

export const getStatus = (tokenOverride?: string) => ({
  configured: Boolean(str(tokenOverride || SERVICE_ENV.HOSTINGER_TOKEN)),
  apiBaseUrl: SERVICE_ENV.HOSTINGER_API_BASE_URL,
});

export const getDomains = async (tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>("/api/domains/v1/portfolio", { tokenOverride });
  return { domains: normalizeList(res), raw: res };
};

export const getDomainDetails = async (domain: string, tokenOverride?: string) => {
  return hostingerRequest(`/api/domains/v1/portfolio/${encodeURIComponent(domain)}`, { tokenOverride });
};

export const getDnsZone = async (domain: string, tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>(`/api/dns/v1/zones/${encodeURIComponent(domain)}`, {
    tokenOverride,
  });
  return { domain, records: normalizeList(res), raw: res };
};

export const updateDnsZone = async (
  domain: string,
  body: HostingerDnsUpdateBody,
  tokenOverride?: string
) => {
  return hostingerRequest(`/api/dns/v1/zones/${encodeURIComponent(domain)}`, {
    method: "PUT",
    body,
    tokenOverride,
  });
};

export const getWebsites = async (query: HostingerWebsitesQuery = {}, tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>("/api/hosting/v1/websites", {
    query: {
      page: query.page ?? 1,
      per_page: query.per_page ?? 25,
      ...(query.domain ? { domain: query.domain } : {}),
      ...(query.username ? { username: query.username } : {}),
      ...(query.is_enabled !== undefined ? { is_enabled: query.is_enabled } : {}),
    },
    tokenOverride,
  });
  return { websites: normalizeList(res), raw: res };
};

export const getOrders = async (tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>("/api/hosting/v1/orders", { tokenOverride });
  return { orders: normalizeList(res), raw: res };
};

interface WebsiteRecord {
  domain?: string;
  username?: string;
  order_id?: number | string;
  vhost_type?: string;
  is_enabled?: boolean;
  website_type?: string;
  root_directory?: string;
  created_at?: string;
}

interface FileEntry {
  name?: string;
  path?: string;
  type?: string;
  size_bytes?: number | null;
}

export const getWebsiteAnalytics = async (domain: string, tokenOverride?: string) => {
  const { websites } = await getWebsites({}, tokenOverride);
  const site = (websites as WebsiteRecord[]).find(
    (w) => String(w.domain || "").toLowerCase() === domain.toLowerCase()
  );
  if (!site) {
    throw AppError.notFound(`Website '${domain}' not found in Hostinger account`);
  }

  const username = str(site.username);
  const orderId = site.order_id ? str(site.order_id) : "";
  const encodedUser = encodeURIComponent(username);
  const encodedDomain = encodeURIComponent(site.domain || domain);

  const [sslRes, cdnRes, cacheRes, subdomainsRes, filesRes, ordersRes, resourceRes] =
    await Promise.all([
      username
        ? safeSection(
            () =>
              hostingerRequest<Record<string, unknown>>(
                `/api/hosting/v1/accounts/${encodedUser}/websites/${encodedDomain}/ssl/status`,
                { tokenOverride }
              ),
            null
          )
        : Promise.resolve({ ok: false, data: null, error: "Missing hosting username" }),
      username
        ? safeSection(
            () =>
              hostingerRequest<Record<string, unknown>>(
                `/api/hosting/v1/accounts/${encodedUser}/websites/${encodedDomain}/cdn/status`,
                { tokenOverride }
              ),
            null
          )
        : Promise.resolve({ ok: false, data: null, error: "Missing hosting username" }),
      username
        ? safeSection(
            () =>
              hostingerRequest<Record<string, unknown>>(
                `/api/hosting/v1/accounts/${encodedUser}/websites/${encodedDomain}/cache/status`,
                { tokenOverride }
              ),
            null
          )
        : Promise.resolve({ ok: false, data: null, error: "Missing hosting username" }),
      username
        ? safeSection(
            () =>
              hostingerRequest<unknown>(
                `/api/hosting/v1/accounts/${encodedUser}/websites/${encodedDomain}/subdomains`,
                { tokenOverride }
              ),
            []
          )
        : Promise.resolve({ ok: false, data: [], error: "Missing hosting username" }),
      username
        ? safeSection(
            () =>
              hostingerRequest<{ path?: string; items?: FileEntry[] }>(
                `/api/hosting/v1/accounts/${encodedUser}/domains/${encodedDomain}/files`,
                { query: { path: "/" }, tokenOverride }
              ),
            { path: "", items: [] }
          )
        : Promise.resolve({ ok: false, data: { path: "", items: [] }, error: "Missing hosting username" }),
      safeSection(() => getOrders(tokenOverride).then((r) => r.orders), []),
      orderId
        ? safeSection(
            () =>
              hostingerRequest<Record<string, unknown>>(
                `/api/agency-hosting/v1/orders/${encodeURIComponent(orderId)}/resource-usage-metrics`,
                { tokenOverride }
              ),
            null
          )
        : Promise.resolve({ ok: false, data: null, error: "Missing order_id" }),
    ]);

  const fileItems: FileEntry[] = Array.isArray(filesRes.data?.items) ? filesRes.data.items : [];
  const fileNamesLower = new Set(fileItems.map((f) => String(f.name || "").toLowerCase()));
  const totalBytes = fileItems.reduce((sum, f) => sum + (Number(f.size_bytes) || 0), 0);
  const subdomains = normalizeList(subdomainsRes.data);
  const matchingOrder =
    (ordersRes.data as Array<{ id?: number | string }>).find(
      (o) => String(o.id ?? "") === orderId
    ) ?? null;

  return {
    domain: site.domain || domain,
    isLive: true,
    analyticsSupported: false,
    analyticsNotice:
      "Hostinger Public API v1 does not expose hPanel web traffic analytics (visitors, requests, bandwidth, access logs) for shared hosting. Displaying live Hostinger API telemetry (SSL, CDN, cache, files, subdomains, and plan resource limits).",
    fetchedAt: new Date().toISOString(),
    website: site,
    order: matchingOrder,
    ssl: sslRes.data,
    cdn: cdnRes.data,
    cache: cacheRes.data,
    subdomains,
    files: fileItems,
    filesSummary: {
      totalItems: fileItems.length,
      filesCount: fileItems.filter((f) => f.type === "file").length,
      directoriesCount: fileItems.filter((f) => f.type === "directory").length,
      totalBytes,
      hasRobotsTxt: fileNamesLower.has("robots.txt"),
      hasLlmsTxt: fileNamesLower.has("llms.txt") || fileNamesLower.has("llms-full.txt"),
      hasHtaccess: fileNamesLower.has(".htaccess"),
      hasSitemap: fileNamesLower.has("sitemap.xml"),
    },
    resourceUsage: resourceRes.data,
    errors: {
      ...(sslRes.ok ? {} : { ssl: sslRes.error }),
      ...(cdnRes.ok ? {} : { cdn: cdnRes.error }),
      ...(cacheRes.ok ? {} : { cache: cacheRes.error }),
      ...(subdomainsRes.ok ? {} : { subdomains: subdomainsRes.error }),
      ...(filesRes.ok ? {} : { files: filesRes.error }),
      ...(resourceRes.ok ? {} : { resourceUsage: resourceRes.error }),
    },
  };
};

export const getSubscriptions = async (tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>("/api/billing/v1/subscriptions", { tokenOverride });
  return { subscriptions: normalizeList(res), raw: res };
};

export const getVirtualMachines = async (tokenOverride?: string) => {
  const res = await hostingerRequest<unknown>("/api/vps/v1/virtual-machines", { tokenOverride });
  return { virtualMachines: normalizeList(res), raw: res };
};

export const getVirtualMachineDetails = async (id: string, tokenOverride?: string) => {
  return hostingerRequest(`/api/vps/v1/virtual-machines/${encodeURIComponent(id)}`, { tokenOverride });
};

export const getVirtualMachineMetrics = async (
  id: string,
  query: HostingerMetricsQuery = {},
  tokenOverride?: string
) => {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return hostingerRequest(`/api/vps/v1/virtual-machines/${encodeURIComponent(id)}/metrics`, {
    query: {
      date_from: query.date_from || yesterday.toISOString(),
      date_to: query.date_to || now.toISOString(),
    },
    tokenOverride,
  });
};

export const controlVirtualMachine = async (
  id: string,
  action: VpsPowerAction,
  tokenOverride?: string
) => {
  return hostingerRequest(
    `/api/vps/v1/virtual-machines/${encodeURIComponent(id)}/${action}`,
    { method: "POST", tokenOverride }
  );
};

export const getOverview = async (tokenOverride?: string) => {
  const status = getStatus(tokenOverride);
  if (!status.configured) {
    throw new AppError(
      "HOSTINGER_TOKEN is not configured in env/dev.env",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  const [websitesRes, domainsRes, subscriptionsRes, vpsRes, ordersRes] = await Promise.all([
    safeSection(() => getWebsites({}, tokenOverride).then((r) => r.websites), []),
    safeSection(() => getDomains(tokenOverride).then((r) => r.domains), []),
    safeSection(() => getSubscriptions(tokenOverride).then((r) => r.subscriptions), []),
    safeSection(() => getVirtualMachines(tokenOverride).then((r) => r.virtualMachines), []),
    safeSection(() => getOrders(tokenOverride).then((r) => r.orders), []),
  ]);

  const websites = websitesRes.data;
  const domains = domainsRes.data;
  const subscriptions = subscriptionsRes.data;
  const virtualMachines = vpsRes.data;
  const orders = ordersRes.data;

  return {
    configured: true,
    summary: {
      websitesCount: websites.length,
      domainsCount: domains.length,
      subscriptionsCount: subscriptions.length,
      activeSubscriptionsCount: subscriptions.filter(
        (s) => String((s as { status?: string }).status || "").toLowerCase() === "active"
      ).length,
      vpsCount: virtualMachines.length,
      runningVpsCount: virtualMachines.filter(
        (v) => String((v as { state?: string }).state || "").toLowerCase() === "running"
      ).length,
      ordersCount: orders.length,
    },
    websites,
    domains,
    subscriptions,
    virtualMachines,
    orders,
    errors: {
      ...(websitesRes.ok ? {} : { websites: websitesRes.error }),
      ...(domainsRes.ok ? {} : { domains: domainsRes.error }),
      ...(subscriptionsRes.ok ? {} : { subscriptions: subscriptionsRes.error }),
      ...(vpsRes.ok ? {} : { virtualMachines: vpsRes.error }),
      ...(ordersRes.ok ? {} : { orders: ordersRes.error }),
    },
  };
};
