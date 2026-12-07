import { PROJECT_TYPES, type ProjectType } from "../../../../../shared/models";
import { AppError, isObjectId, str } from "../../../../../shared/utils";
import type { ProjectBody, ProjectSpecificationInput } from "./project.types";

const TYPE_ALIASES: Record<string, ProjectType> = {
  social: "socialmedia",
  "social-media": "socialmedia",
  social_media: "socialmedia",
  "social media": "socialmedia",
};

/** Normalizes incoming project type aliases into schema enum values. */
export const normalizeProjectType = (value: unknown): ProjectType | undefined => {
  const raw = str(value).toLowerCase();
  if (!raw) return undefined;
  const normalized = TYPE_ALIASES[raw] ?? raw;
  return (PROJECT_TYPES as readonly string[]).includes(normalized) ? (normalized as ProjectType) : undefined;
};

/** Parses and validates project credential specifications array. */
export const parseSpecifications = (
  raw: unknown
): Array<{ _id?: string; name: string; token: string }> => {
  if (raw === undefined || raw === null || raw === "") return [];

  let list: unknown = raw;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      throw AppError.badRequest("Specifications must be a valid JSON array");
    }
  }

  if (!Array.isArray(list)) {
    throw AppError.badRequest("Specifications must be an array");
  }

  const normalized: Array<{ _id?: string; name: string; token: string }> = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") {
      throw AppError.badRequest("Each specification must be an object with name and token");
    }
    const item = entry as ProjectSpecificationInput;
    const name = str(item.name ?? item.key);
    const token = str(item.token ?? item.value);

    if (!name && !token) continue;
    if (!name || !token) {
      throw AppError.badRequest("Each specification requires both name and token");
    }

    const row: { _id?: string; name: string; token: string } = { name, token };
    const specId = str(item._id);
    if (isObjectId(specId)) {
      row._id = specId;
    }
    normalized.push(row);
  }

  return normalized;
};

/** Validates payload for creating a project. */
export const validateCreateProject = (data: Partial<ProjectBody>): void => {
  const title = str(data.title);
  if (!title) {
    throw AppError.badRequest("Project title is required");
  }

  if (data.type !== undefined && str(data.type) !== "" && !normalizeProjectType(data.type)) {
    throw AppError.badRequest(`Project type must be one of: ${PROJECT_TYPES.join(", ")}`);
  }

  if (data.specifications !== undefined) {
    parseSpecifications(data.specifications);
  }
};

/** Validates payload for updating a project. */
export const validateUpdateProject = (data: Partial<ProjectBody>): void => {
  if (data.title !== undefined && !str(data.title)) {
    throw AppError.badRequest("Project title cannot be empty");
  }

  if (data.type !== undefined && str(data.type) !== "" && !normalizeProjectType(data.type)) {
    throw AppError.badRequest(`Project type must be one of: ${PROJECT_TYPES.join(", ")}`);
  }

  if (data.specifications !== undefined) {
    parseSpecifications(data.specifications);
  }
};
