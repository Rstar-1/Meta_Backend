import { HTTP_STATUS } from "../../../../../shared/constants";
import { AppError, fetchProjectCredentialsFromService, logger, str } from "../../../../../shared/utils";
import { SERVICE_ENV } from "../../config/env";
import type {
  GithubOverviewQuery,
  GithubRepoActivityQuery,
  GithubRepoRecord,
  GithubReposQuery,
  GithubSectionResult,
} from "./github.types";
import { parsePerPage } from "./github.validation";

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  tokenOverride?: string;
}

const cleanToken = (raw?: string): string =>
  str(raw).replace(/^GITHUB_TOKEN=/i, "").trim();

const resolveGithubConfig = async (
  overrides: { token?: string; owner?: string; repo?: string; projectId?: string } = {}
) => {
  const directToken = cleanToken(overrides.token);
  const directOwner = str(overrides.owner);
  const rawQueryRepo = str(overrides.repo);

  if (directToken && directOwner && !str(overrides.projectId)) {
    return {
      token: directToken,
      owner: directOwner,
      repo: rawQueryRepo.toLowerCase() === "all" ? "" : rawQueryRepo,
      branch: "",
      folder: "",
      configuredRepo: rawQueryRepo.toLowerCase() === "all" ? "" : rawQueryRepo,
      source: "header" as const,
      project: null,
    };
  }

  const projectCreds = await fetchProjectCredentialsFromService(
    "github",
    overrides.projectId,
    "github-service"
  );
  const specs = projectCreds?.specs ?? {};

  const dbToken = cleanToken(specs.GITHUB_TOKEN || specs.TOKEN);
  const token = directToken || dbToken;

  const owner = directOwner || str(specs.GITHUB_OWNER);
  const branch = str(specs.GITHUB_BRANCH);
  const folder = str(specs.GITHUB_FOLDER);

  const repo =
    rawQueryRepo.toLowerCase() === "all"
      ? ""
      : rawQueryRepo || str(specs.GITHUB_REPO);

  return {
    token,
    owner,
    repo,
    branch,
    folder,
    configuredRepo: str(specs.GITHUB_REPO),
    source: directToken ? "header" : dbToken ? "project-service" : "none",
    project: projectCreds?.projectId
      ? { id: projectCreds.projectId, title: projectCreds.projectTitle }
      : null,
  };
};

const normalizeList = <T = unknown>(payload: unknown): T[] => {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
    if (Array.isArray(obj.workflow_runs)) return obj.workflow_runs as T[];
    if (Array.isArray(obj.workflows)) return obj.workflows as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
  }
  return [];
};

const sortByTimestampDesc = <T extends Record<string, unknown>>(list: T[]): T[] =>
  [...list].sort((a, b) => {
    const tA = new Date(String(a.updated_at || a.pushed_at || a.created_at || 0)).getTime() || 0;
    const tB = new Date(String(b.updated_at || b.pushed_at || b.created_at || 0)).getTime() || 0;
    return tB - tA;
  });

export const githubRequest = async <T = unknown>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> => {
  const token = cleanToken(options.tokenOverride);
  const baseUrl = SERVICE_ENV.GITHUB_API_BASE_URL.replace(/\/+$/, "");
  const url = new URL(`${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`);

  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Meta-Backend-Github-Service",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers,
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
    const msg = errObj.message || errObj.error || `GitHub API error (${response.status})`;
    logger.error(`[GITHUB API ERROR] ${options.method ?? "GET"} ${endpoint} -> ${response.status}: ${msg}`);
    throw new AppError(msg, response.status);
  }

  return parsed as T;
};

const safeSection = async <T>(
  fn: () => Promise<T>,
  fallback: T
): Promise<GithubSectionResult<T>> => {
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

export const getStatus = async (tokenOverride?: string, projectId?: string) => {
  const cfg = await resolveGithubConfig({ token: tokenOverride, projectId });
  return {
    configured: Boolean(cfg.token || cfg.owner),
    hasToken: Boolean(cfg.token),
    source: cfg.source,
    project: cfg.project,
    defaultOwner: cfg.owner || null,
    defaultRepo: cfg.repo || cfg.configuredRepo || null,
  };
};

const fetchPaginatedRepos = async (
  endpoint: string,
  token: string,
  extraQuery: Record<string, string | number | boolean | undefined>,
  explicitPage?: number,
  explicitPerPage?: number,
  maxPages = 5
): Promise<GithubRepoRecord[]> => {
  if (explicitPage !== undefined) {
    const raw = await githubRequest<unknown>(endpoint, {
      tokenOverride: token,
      query: { ...extraQuery, per_page: explicitPerPage ?? 100, page: explicitPage },
    });
    return normalizeList<GithubRepoRecord>(raw);
  }

  const all: GithubRepoRecord[] = [];
  const perPage = explicitPerPage ?? 100;
  for (let page = 1; page <= maxPages; page++) {
    const raw = await githubRequest<unknown>(endpoint, {
      tokenOverride: token,
      query: { ...extraQuery, per_page: perPage, page },
    });
    const chunk = normalizeList<GithubRepoRecord>(raw);
    all.push(...chunk);
    if (chunk.length < perPage) break;
  }
  return all;
};

const mergeRepos = (primary: GithubRepoRecord[], secondary: GithubRepoRecord[]): GithubRepoRecord[] => {
  const map = new Map<string, GithubRepoRecord>();
  for (const r of [...primary, ...secondary]) {
    const key = str(r.full_name || `${str(r.owner?.login)}/${str(r.name)}`).toLowerCase();
    if (!key) continue;
    if (!map.has(key)) map.set(key, r);
  }
  return sortByTimestampDesc(Array.from(map.values()) as Array<GithubRepoRecord & Record<string, unknown>>);
};

const fetchReposWithConfig = async (
  cfg: { token: string; owner: string },
  query: GithubReposQuery = {}
): Promise<GithubRepoRecord[]> => {
  const { token, owner } = cfg;
  const hasExplicitPage = query.page !== undefined && str(query.page) !== "";
  const explicitPage = hasExplicitPage ? parsePerPage(query.page, 1, 100) : undefined;
  const perPage = query.per_page !== undefined ? parsePerPage(query.per_page, 100, 100) : 100;

  if (!token && !owner) {
    throw new AppError(
      "GitHub credentials not configured in project-service. Add an active GitHub project with GITHUB_TOKEN or GITHUB_OWNER.",
      HTTP_STATUS.SERVICE_UNAVAILABLE
    );
  }

  let userRepos: GithubRepoRecord[] = [];
  if (token) {
    const fetched = await fetchPaginatedRepos(
      "/user/repos",
      token,
      {
        sort: "updated",
        affiliation: "owner,collaborator,organization_member",
        ...(str(query.type) ? { type: str(query.type) } : {}),
      },
      explicitPage,
      perPage
    );
    if (owner) {
      const target = owner.toLowerCase();
      userRepos = fetched.filter((r) => str(r.owner?.login).toLowerCase() === target);
    } else {
      userRepos = fetched;
    }
  }

  if (!owner) return sortByTimestampDesc(userRepos as Array<GithubRepoRecord & Record<string, unknown>>);

  const ownerReposRes = await safeSection(
    () =>
      fetchPaginatedRepos(
        `/users/${encodeURIComponent(owner)}/repos`,
        token,
        { sort: "updated", type: str(query.type) || "all" },
        explicitPage,
        perPage
      ),
    [] as GithubRepoRecord[]
  );

  const merged = mergeRepos(userRepos, ownerReposRes.data);
  if (merged.length === 0 && !ownerReposRes.ok && ownerReposRes.error && userRepos.length === 0) {
    throw new AppError(ownerReposRes.error, HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
  return merged;
};

export const getRepos = async (
  query: GithubReposQuery = {},
  tokenOverride?: string,
  projectId?: string
): Promise<GithubRepoRecord[]> => {
  const cfg = await resolveGithubConfig({
    token: tokenOverride,
    owner: query.owner,
    projectId: projectId || query.projectId,
  });
  return fetchReposWithConfig(cfg, query);
};

const splitFullName = (repoObj: GithubRepoRecord, fallbackOwner: string) => {
  const owner = str(repoObj.owner?.login) || str(repoObj.full_name).split("/")[0] || fallbackOwner;
  const name = str(repoObj.name) || str(repoObj.full_name).split("/")[1] || "";
  return {
    owner,
    name,
    fullName: str(repoObj.full_name) || (owner && name ? `${owner}/${name}` : ""),
  };
};

export const getOverview = async (
  query: GithubOverviewQuery = {},
  tokenOverride?: string,
  projectId?: string
) => {
  const cfg = await resolveGithubConfig({
    token: tokenOverride,
    owner: query.owner,
    repo: query.repo,
    projectId: projectId || query.projectId,
  });

  let repos = await fetchReposWithConfig(cfg, {
    ...(query.per_page !== undefined ? { per_page: query.per_page } : {}),
  });

  if (cfg.repo) {
    const targetRepo = cfg.repo.toLowerCase();
    const filtered = repos.filter(
      (r) => str(r.name).toLowerCase() === targetRepo || str(r.full_name).toLowerCase() === targetRepo
    );
    if (filtered.length > 0) {
      repos = filtered;
    } else if (cfg.owner) {
      const single = await githubRequest<GithubRepoRecord>(
        `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`,
        { tokenOverride: cfg.token }
      );
      if (single?.name) repos = [single];
    }
  }

  const targetRepos = repos.slice(0, 10);
  const errors: Record<string, string> = {};

  const attachRepoFromSearch = (item: Record<string, unknown>): Record<string, unknown> => {
    const repoUrl = str(item.repository_url);
    const fullName = repoUrl ? repoUrl.replace(/^.*\/repos\//i, "") : cfg.owner;
    return { ...item, repository: fullName };
  };

  const canSearchAllOwnerRepos = Boolean(cfg.owner && !cfg.repo && repos.length > 5);
  const [searchPullsRes, searchIssuesRes] = canSearchAllOwnerRepos
    ? await Promise.all([
        safeSection(
          async () =>
            normalizeList<Record<string, unknown>>(
              await githubRequest<unknown>("/search/issues", {
                tokenOverride: cfg.token,
                query: { q: `user:${cfg.owner} is:pr`, sort: "updated", order: "desc", per_page: 50 },
              })
            ).map(attachRepoFromSearch),
          [] as Record<string, unknown>[]
        ),
        safeSection(
          async () =>
            normalizeList<Record<string, unknown>>(
              await githubRequest<unknown>("/search/issues", {
                tokenOverride: cfg.token,
                query: { q: `user:${cfg.owner} is:issue`, sort: "updated", order: "desc", per_page: 50 },
              })
            ).map(attachRepoFromSearch),
          [] as Record<string, unknown>[]
        ),
      ])
    : [
        { ok: false, data: [] as Record<string, unknown>[] },
        { ok: false, data: [] as Record<string, unknown>[] },
      ];

  const needPerRepoPulls = !searchPullsRes.ok;
  const needPerRepoIssues = !searchIssuesRes.ok;

  const activityResults = await Promise.all(
    targetRepos.map(async (repoObj) => {
      const { owner, name, fullName } = splitFullName(repoObj, cfg.owner);
      if (!owner || !name) {
        return { pulls: [], issues: [], workflows: [] };
      }
      const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

      const [pullsRes, issuesRes, workflowsRes] = await Promise.all([
        needPerRepoPulls
          ? safeSection(
              async () =>
                normalizeList<Record<string, unknown>>(
                  await githubRequest<unknown>(`${repoPath}/pulls`, {
                    tokenOverride: cfg.token,
                    query: { state: "all", per_page: 15, sort: "updated", direction: "desc" },
                  })
                ).map((item) => ({ ...item, repository: fullName })),
              [] as Record<string, unknown>[]
            )
          : Promise.resolve({ ok: true, data: [] as Record<string, unknown>[] }),
        needPerRepoIssues
          ? safeSection(
              async () =>
                normalizeList<Record<string, unknown>>(
                  await githubRequest<unknown>(`${repoPath}/issues`, {
                    tokenOverride: cfg.token,
                    query: { state: "all", per_page: 15, sort: "updated", direction: "desc" },
                  })
                )
                  .filter((item) => !item.pull_request)
                  .map((item) => ({ ...item, repository: fullName })),
              [] as Record<string, unknown>[]
            )
          : Promise.resolve({ ok: true, data: [] as Record<string, unknown>[] }),
        safeSection(
          async () =>
            normalizeList<Record<string, unknown>>(
              await githubRequest<unknown>(`${repoPath}/actions/runs`, {
                tokenOverride: cfg.token,
                query: { per_page: 10 },
              })
            ).map((item) => ({ ...item, repository: fullName })),
          [] as Record<string, unknown>[]
        ),
      ]);

      if (!pullsRes.ok && "error" in pullsRes && typeof pullsRes.error === "string" && pullsRes.error) {
        errors[`${fullName}:pulls`] = pullsRes.error;
      }
      if (!issuesRes.ok && "error" in issuesRes && typeof issuesRes.error === "string" && issuesRes.error) {
        errors[`${fullName}:issues`] = issuesRes.error;
      }
      if (!workflowsRes.ok && workflowsRes.error) errors[`${fullName}:workflows`] = workflowsRes.error;

      return {
        pulls: pullsRes.data,
        issues: issuesRes.data,
        workflows: workflowsRes.data,
      };
    })
  );

  const pulls = sortByTimestampDesc(
    needPerRepoPulls ? activityResults.flatMap((r) => r.pulls) : searchPullsRes.data
  ).slice(0, 50);
  const issues = sortByTimestampDesc(
    needPerRepoIssues ? activityResults.flatMap((r) => r.issues) : searchIssuesRes.data
  ).slice(0, 50);
  const workflows = sortByTimestampDesc(activityResults.flatMap((r) => r.workflows)).slice(0, 50);

  return {
    configured: Boolean(cfg.token || cfg.owner),
    hasToken: Boolean(cfg.token),
    source: cfg.source,
    project: cfg.project,
    owner: cfg.owner || null,
    repo: cfg.repo || null,
    configuredRepo: cfg.configuredRepo || null,
    summary: {
      reposCount: repos.length,
      publicReposCount: repos.filter((r) => !r.private).length,
      pullsCount: pulls.length,
      openPullsCount: pulls.filter((p) => String(p.state || "").toLowerCase() === "open").length,
      issuesCount: issues.length,
      openIssuesCount: issues.filter((i) => String(i.state || "").toLowerCase() === "open").length,
      workflowsCount: workflows.length,
    },
    repos,
    pulls,
    issues,
    workflows,
    errors,
    fetchedAt: new Date().toISOString(),
  };
};

export const getRepoDetails = async (
  owner: string,
  repo: string,
  tokenOverride?: string,
  projectId?: string
) => {
  const { token } = await resolveGithubConfig({ token: tokenOverride, projectId });
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const [repository, commitsRes, workflowsRes, branchesRes, pullsRes, issuesRes] = await Promise.all([
    githubRequest<GithubRepoRecord>(repoPath, { tokenOverride: token }),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/commits`, {
            tokenOverride: token,
            query: { per_page: 20 },
          })
        ),
      [] as Record<string, unknown>[]
    ),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/actions/runs`, {
            tokenOverride: token,
            query: { per_page: 10 },
          })
        ),
      [] as Record<string, unknown>[]
    ),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/branches`, {
            tokenOverride: token,
            query: { per_page: 30 },
          })
        ),
      [] as Record<string, unknown>[]
    ),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/pulls`, {
            tokenOverride: token,
            query: { state: "all", per_page: 15 },
          })
        ),
      [] as Record<string, unknown>[]
    ),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/issues`, {
            tokenOverride: token,
            query: { state: "all", per_page: 15 },
          })
        ).filter((item) => !item.pull_request),
      [] as Record<string, unknown>[]
    ),
  ]);

  const errors: Record<string, string> = {};
  if (!commitsRes.ok && commitsRes.error) errors.commits = commitsRes.error;
  if (!workflowsRes.ok && workflowsRes.error) errors.workflows = workflowsRes.error;
  if (!branchesRes.ok && branchesRes.error) errors.branches = branchesRes.error;
  if (!pullsRes.ok && pullsRes.error) errors.pulls = pullsRes.error;
  if (!issuesRes.ok && issuesRes.error) errors.issues = issuesRes.error;

  return {
    repository,
    commits: commitsRes.data,
    workflows: workflowsRes.data,
    branches: branchesRes.data,
    pulls: pullsRes.data,
    issues: issuesRes.data,
    errors,
    fetchedAt: new Date().toISOString(),
  };
};

export const getRepoCommits = async (
  owner: string,
  repo: string,
  query: GithubRepoActivityQuery = {},
  tokenOverride?: string,
  projectId?: string
) => {
  const { token, branch } = await resolveGithubConfig({ token: tokenOverride, projectId });
  const ref = str(query.sha || query.branch || branch);
  const payload = await githubRequest<unknown>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits`,
    {
      tokenOverride: token,
      query: {
        per_page: parsePerPage(query.per_page, 30, 100),
        page: parsePerPage(query.page, 1, 100),
        ...(ref ? { sha: ref } : {}),
      },
    }
  );
  return normalizeList<Record<string, unknown>>(payload);
};

export const getRepoWorkflows = async (
  owner: string,
  repo: string,
  query: GithubRepoActivityQuery = {},
  tokenOverride?: string,
  projectId?: string
) => {
  const { token } = await resolveGithubConfig({ token: tokenOverride, projectId });
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const perPage = parsePerPage(query.per_page, 20, 100);
  const page = parsePerPage(query.page, 1, 100);

  const [runsPayload, definitionsPayload] = await Promise.all([
    githubRequest<{ total_count?: number; workflow_runs?: unknown[] }>(`${repoPath}/actions/runs`, {
      tokenOverride: token,
      query: { per_page: perPage, page },
    }),
    safeSection(
      async () =>
        normalizeList<Record<string, unknown>>(
          await githubRequest<unknown>(`${repoPath}/actions/workflows`, {
            tokenOverride: token,
            query: { per_page: perPage },
          })
        ),
      [] as Record<string, unknown>[]
    ),
  ]);

  const workflowRuns = normalizeList<Record<string, unknown>>(runsPayload);
  return {
    totalCount: runsPayload.total_count ?? workflowRuns.length,
    workflowRuns,
    workflows: definitionsPayload.data,
    fetchedAt: new Date().toISOString(),
  };
};

export const getRepoTraffic = async (
  owner: string,
  repo: string,
  tokenOverride?: string,
  projectId?: string
) => {
  const { token } = await resolveGithubConfig({ token: tokenOverride, projectId });
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const [viewsRes, clonesRes, pathsRes, referrersRes] = await Promise.all([
    safeSection(() => githubRequest<Record<string, unknown>>(`${repoPath}/traffic/views`, { tokenOverride: token }), null),
    safeSection(() => githubRequest<Record<string, unknown>>(`${repoPath}/traffic/clones`, { tokenOverride: token }), null),
    safeSection(() => githubRequest<unknown[]>(`${repoPath}/traffic/popular/paths`, { tokenOverride: token }), [] as unknown[]),
    safeSection(() => githubRequest<unknown[]>(`${repoPath}/traffic/popular/referrers`, { tokenOverride: token }), [] as unknown[]),
  ]);

  const errors: Record<string, string> = {};
  if (!viewsRes.ok && viewsRes.error) errors.views = viewsRes.error;
  if (!clonesRes.ok && clonesRes.error) errors.clones = clonesRes.error;
  if (!pathsRes.ok && pathsRes.error) errors.popularPaths = pathsRes.error;
  if (!referrersRes.ok && referrersRes.error) errors.popularReferrers = referrersRes.error;

  return {
    views: viewsRes.data,
    clones: clonesRes.data,
    popularPaths: pathsRes.data,
    popularReferrers: referrersRes.data,
    errors,
    fetchedAt: new Date().toISOString(),
  };
};
