import mongoose from "mongoose";
import { ENV } from "../config/env";
import { Project, type ProjectType } from "../models/Project.model";
import { isObjectId, str } from "./helpers";

export interface ProjectSpecificationEntry {
  name: string;
  token: string;
}

export interface ResolvedProjectCredentials {
  projectId?: string;
  projectTitle?: string;
  type?: ProjectType;
  specifications?: ProjectSpecificationEntry[];
  specs: Record<string, string>;
}

const stripEnvPrefix = (key: string, val: string): string => {
  const cleanKey = key.trim();
  const cleanVal = val.trim();
  if (cleanKey && cleanVal.toUpperCase().startsWith(`${cleanKey.toUpperCase()}=`)) {
    return cleanVal.slice(cleanKey.length + 1).trim();
  }
  return cleanVal;
};

/** Loads active specification credentials for a given project type directly from MongoDB when connected. */
export const loadProjectCredentials = async (
  type: ProjectType,
  preferredProjectId?: string
): Promise<ResolvedProjectCredentials | null> => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    return null;
  }

  try {
    const cleanProjectId = str(preferredProjectId);
    const selectFields = "id title type specifications isActive";

    let doc: {
      _id?: unknown;
      id?: string;
      title?: string;
      type?: ProjectType;
      specifications?: Array<{ name?: string; token?: string }>;
    } | null = null;

    if (cleanProjectId) {
      doc = await Project.findOne({
        type,
        isDeleted: false,
        $or: isObjectId(cleanProjectId)
          ? [{ _id: new mongoose.Types.ObjectId(cleanProjectId) }, { id: cleanProjectId }]
          : [{ id: cleanProjectId }],
      })
        .select(selectFields)
        .lean();
    }

    if (!doc) {
      doc = await Project.findOne({ type, isActive: true, isDeleted: false })
        .sort({ createdAt: -1 })
        .select(selectFields)
        .lean();
    }

    if (!doc) return null;

    const specs: Record<string, string> = {};
    const specifications: ProjectSpecificationEntry[] = [];
    for (const item of Array.isArray(doc.specifications) ? doc.specifications : []) {
      const name = str(item?.name).toUpperCase();
      const token = stripEnvPrefix(name, str(item?.token));
      if (name && token) {
        specs[name] = token;
        specifications.push({ name: str(item?.name), token });
      }
    }

    return {
      projectId: str(doc.id) || (doc._id ? String(doc._id) : undefined),
      projectTitle: str(doc.title) || undefined,
      type: doc.type || type,
      specifications,
      specs,
    };
  } catch {
    return null;
  }
};

/** Fetches active project credentials from project-service via HTTP, with direct MongoDB fallback. */
export const fetchProjectCredentialsFromService = async (
  type: ProjectType,
  preferredProjectId?: string,
  callerService = "internal-service"
): Promise<ResolvedProjectCredentials | null> => {
  const baseUrl = ENV.PROJECT_SERVICE_URL.replace(/\/+$/, "");
  const cleanProjectId = str(preferredProjectId);
  const url = new URL(`${baseUrl}/api/projects/internal/credentials/${encodeURIComponent(type)}`);
  if (cleanProjectId) {
    url.searchParams.set("projectId", cleanProjectId);
  }

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "x-internal-service": callerService,
      },
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: ResolvedProjectCredentials | null;
      };
      if (json?.data && json.data.specs) {
        return json.data;
      }
    }
  } catch {
    /* fallback to direct MongoDB lookup below if project-service is still starting or unreachable in tests */
  }

  return loadProjectCredentials(type, cleanProjectId || undefined);
};
