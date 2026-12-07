import { AppError, str } from "../../../../../shared/utils";

const OWNER_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;
const REPO_RE = /^[a-z0-9._-]{1,100}$/i;

export const validateOwnerParam = (owner: unknown): string => {
  const clean = str(owner);
  if (!clean || !OWNER_RE.test(clean)) {
    throw AppError.badRequest("Valid GitHub owner or organization name is required");
  }
  return clean;
};

export const validateRepoParam = (repo: unknown): string => {
  const clean = str(repo);
  if (!clean || !REPO_RE.test(clean)) {
    throw AppError.badRequest("Valid GitHub repository name is required");
  }
  return clean;
};

export const parsePerPage = (value: unknown, fallback = 30, max = 100): number => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
};
