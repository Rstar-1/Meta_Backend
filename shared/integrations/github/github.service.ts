import fs from "fs";
import { ENV } from "../../config/env";
import { logger } from "../../utils/logger";

export interface GitHubUploadResult {
  url: string;
  rawUrl: string;
  filename: string;
  path: string;
  sha?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

const repoVisibilityCache = new Map<string, boolean>();

export const clearRepoVisibilityCache = (): void => {
  repoVisibilityCache.clear();
};

const isRepoPrivate = async (owner: string, repo: string, token?: string): Promise<boolean> => {
  const key = `${owner}/${repo}`.toLowerCase();
  const cached = repoVisibilityCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "Ecom-Api-Image-Uploader",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { private?: boolean };
    const isPriv = Boolean(data?.private);
    repoVisibilityCache.set(key, isPriv);
    return isPriv;
  } catch {
    return false;
  }
};

const buildStoredImageUrl = async (
  owner: string,
  repo: string,
  branch: string,
  targetPath: string,
  token?: string
): Promise<string> => {
  const encodedPath = targetPath.split("/").map(encodeURIComponent).join("/");
  if (await isRepoPrivate(owner, repo, token)) {
    return `/api/media/github/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
  }
  return `https://raw.githubusercontent.com/${owner}/${repo}/refs/heads/${branch}/${targetPath}`;
};

export const parseGitHubRawUrl = (
  rawUrl: string
): { owner: string; repo: string; branch: string; path: string } | null => {
  try {
    const u = new URL(rawUrl.trim());
    if (u.hostname !== "raw.githubusercontent.com") return null;
    const parts = u.pathname.replace(/^\/+/, "").split("/").map(decodeURIComponent);
    if (parts.length < 4) return null;
    const [owner, repo] = parts;
    if (!owner || !repo) return null;
    if (parts[2] === "refs" && parts[3] === "heads" && parts.length >= 6 && parts[4]) {
      return { owner, repo, branch: parts[4], path: parts.slice(5).join("/") };
    }
    if (!parts[2]) return null;
    return { owner, repo, branch: parts[2], path: parts.slice(3).join("/") };
  } catch {
    return null;
  }
};

export const fetchGitHubMedia = async (params: {
  owner: string;
  repo: string;
  branch?: string;
  path: string;
}): Promise<{ buffer: Buffer; contentType: string } | null> => {
  const owner = params.owner.trim();
  const repo = params.repo.trim();
  const branch = (params.branch || ENV.GITHUB_BRANCH || "main").trim();
  const filePath = params.path.replace(/^\/+/, "").trim();
  if (!owner || !repo || !filePath || filePath.includes("..")) return null;
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo)) return null;

  const token = ENV.GITHUB_TOKEN?.trim();
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;

  const res = await fetch(apiUrl, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "Ecom-Api-Image-Proxy",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;

  const arrayBuffer = await res.arrayBuffer();
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  const headerType = res.headers.get("content-type")?.split(";")[0]?.trim();
  const contentType =
    headerType && headerType !== "application/octet-stream"
      ? headerType
      : MIME_BY_EXT[ext] || "application/octet-stream";

  return { buffer: Buffer.from(arrayBuffer), contentType };
};

export const uploadFileToGitHub = async (
  file: Express.Multer.File
): Promise<string | null> => {
  const token = ENV.GITHUB_TOKEN?.trim();
  const owner = ENV.GITHUB_OWNER?.trim() || "Rstar-1";
  const repo = ENV.GITHUB_REPO?.trim() || "generic_images";
  const branch = ENV.GITHUB_BRANCH?.trim() || "main";
  const folder = (ENV.GITHUB_FOLDER?.trim() || "ashmita").replace(/^\/+|\/+$/g, "");

  if (!token) {
    logger.warn("⚠️ GITHUB_TOKEN is not configured in env/dev.env. Cannot upload file to GitHub.");
    return null;
  }

  try {
    let buffer: Buffer;
    if (file.buffer) {
      buffer = file.buffer;
    } else if (file.path && fs.existsSync(file.path)) {
      buffer = fs.readFileSync(file.path);
    } else {
      logger.error(`GitHub upload failed: No buffer or file path found for ${file.originalname}`);
      return null;
    }

    const cleanFilename = file.filename || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${file.originalname.replace(/\s+/g, "_")}`;
    const targetPath = folder ? `${folder}/${cleanFilename}` : cleanFilename;
    const base64Content = buffer.toString("base64");
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${targetPath}`;

    let sha: string | undefined;
    if (file.filename) {
      try {
        const checkRes = await fetch(`${apiUrl}?ref=${branch}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github.v3+json",
            "User-Agent": "Ecom-Api-Image-Uploader",
          },
          signal: AbortSignal.timeout(5000),
        });
        if (checkRes.ok) {
          const existingData = (await checkRes.json()) as { sha?: string };
          sha = existingData?.sha;
        }
      } catch {
        /* ignore not found */
      }
    }

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
        "User-Agent": "Ecom-Api-Image-Uploader",
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        message: `Upload ${cleanFilename} via Ecom API`,
        content: base64Content,
        branch,
        ...(sha ? { sha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errorText = await putRes.text();
      logger.error(`GitHub API upload failed (${putRes.status}): ${errorText}`);
      return null;
    }

    const mediaUrl = await buildStoredImageUrl(owner, repo, branch, targetPath, token);
    logger.info(`✅ Image uploaded to GitHub successfully: ${mediaUrl}`);
    return mediaUrl;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`GitHub upload exception: ${message}`);
    return null;
  }
};

export const uploadBase64ToGitHub = async (
  base64OrUrl: string | undefined,
  prefix = "img"
): Promise<string> => {
  if (!base64OrUrl || typeof base64OrUrl !== "string") return "";

  const trimmed = base64OrUrl.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("//")
  ) {
    return trimmed;
  }

  const match = trimmed.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (!match) {
    return trimmed;
  }

  const rawExt = (match[1] ?? "jpg").toLowerCase();
  const ext = rawExt === "jpeg" ? "jpg" : rawExt === "svg+xml" ? "svg" : rawExt;
  const base64Data: string = match[2] ?? "";

  const token = ENV.GITHUB_TOKEN?.trim();
  const owner = ENV.GITHUB_OWNER?.trim() || "Rstar-1";
  const repo = ENV.GITHUB_REPO?.trim() || "generic_images";
  const branch = ENV.GITHUB_BRANCH?.trim() || "main";
  const folder = (ENV.GITHUB_FOLDER?.trim() || "ashmita").replace(/^\/+|\/+$/g, "");

  const cleanPrefix =
    prefix
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "img";
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${cleanPrefix}.${ext}`;

  if (!token) {
    logger.warn("⚠️ GITHUB_TOKEN is not configured in env/dev.env. Cannot upload base64 image to GitHub.");
    return "";
  }

  try {
    const targetPath = folder ? `${folder}/${filename}` : filename;
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${targetPath}`;

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
        "User-Agent": "Ecom-Api-Image-Uploader",
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        message: `Upload ${filename} via Ecom API`,
        content: base64Data,
        branch,
      }),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      logger.error(`GitHub API upload failed (${putRes.status}): ${errText}`);
      return "";
    }

    const mediaUrl = await buildStoredImageUrl(owner, repo, branch, targetPath, token);
    logger.info(`✅ Base64 image uploaded to GitHub successfully: ${mediaUrl}`);
    return mediaUrl;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`GitHub upload exception: ${message}`);
    return "";
  }
};
