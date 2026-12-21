import type { ParamsDictionary } from "express-serve-static-core";
import type { ApiHandler, EmptyParams } from "../../../../../shared/types/http";
import { successResponse } from "../../../../../shared/utils";
import type { GithubOverviewQuery, GithubRepoActivityQuery, GithubReposQuery } from "./github.types";
import * as service from "./github.service";
import { validateOwnerParam, validateRepoParam } from "./github.validation";

interface RepoParams extends ParamsDictionary {
  owner: string;
  repo: string;
}

const readTokenOverride = (req: {
  header: (name: string) => string | undefined;
  query?: object;
}) => {
  const tokenQuery = (req.query as { token?: unknown } | undefined)?.token;
  return req.header("x-github-token") || (typeof tokenQuery === "string" ? tokenQuery : undefined);
};

const readProjectId = (req: {
  header: (name: string) => string | undefined;
  query?: object;
}) => {
  const projectQuery = (req.query as { projectId?: unknown } | undefined)?.projectId;
  return req.header("x-project-id") || (typeof projectQuery === "string" ? projectQuery : undefined);
};

export const getStatus: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getStatus(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub configuration status fetched");
  } catch (error) {
    next(error);
  }
};

export const getOverview: ApiHandler<EmptyParams, never, GithubOverviewQuery> = async (req, res, next) => {
  try {
    const data = await service.getOverview(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub overview fetched");
  } catch (error) {
    next(error);
  }
};

export const getRepos: ApiHandler<EmptyParams, never, GithubReposQuery> = async (req, res, next) => {
  try {
    const data = await service.getReposTab(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub repositories fetched");
  } catch (error) {
    next(error);
  }
};

export const getPulls: ApiHandler<EmptyParams, never, GithubOverviewQuery> = async (req, res, next) => {
  try {
    const data = await service.getPullsTab(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub pull requests fetched");
  } catch (error) {
    next(error);
  }
};

export const getIssues: ApiHandler<EmptyParams, never, GithubOverviewQuery> = async (req, res, next) => {
  try {
    const data = await service.getIssuesTab(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub issues fetched");
  } catch (error) {
    next(error);
  }
};

export const getWorkflows: ApiHandler<EmptyParams, never, GithubOverviewQuery> = async (req, res, next) => {
  try {
    const data = await service.getWorkflowsTab(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub workflows fetched");
  } catch (error) {
    next(error);
  }
};

export const getRepoDetails: ApiHandler<RepoParams> = async (req, res, next) => {
  try {
    const owner = validateOwnerParam(req.params.owner);
    const repo = validateRepoParam(req.params.repo);
    const data = await service.getRepoDetails(owner, repo, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub repository details fetched");
  } catch (error) {
    next(error);
  }
};

export const getRepoCommits: ApiHandler<RepoParams, never, GithubRepoActivityQuery> = async (req, res, next) => {
  try {
    const owner = validateOwnerParam(req.params.owner);
    const repo = validateRepoParam(req.params.repo);
    const data = await service.getRepoCommits(owner, repo, req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub commits fetched");
  } catch (error) {
    next(error);
  }
};

export const getRepoWorkflows: ApiHandler<RepoParams, never, GithubRepoActivityQuery> = async (req, res, next) => {
  try {
    const owner = validateOwnerParam(req.params.owner);
    const repo = validateRepoParam(req.params.repo);
    const data = await service.getRepoWorkflows(owner, repo, req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub workflows fetched");
  } catch (error) {
    next(error);
  }
};

export const getRepoTraffic: ApiHandler<RepoParams> = async (req, res, next) => {
  try {
    const owner = validateOwnerParam(req.params.owner);
    const repo = validateRepoParam(req.params.repo);
    const data = await service.getRepoTraffic(owner, repo, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "GitHub traffic analytics fetched");
  } catch (error) {
    next(error);
  }
};
