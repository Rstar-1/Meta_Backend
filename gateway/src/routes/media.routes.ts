import { Router, type Request, type Response, type NextFunction } from "express";
import { fetchGitHubMedia, parseGitHubRawUrl } from "../../../shared/integrations/github";
import { AppError } from "../../../shared/utils";

const router = Router();

const sendMedia = async (
  params: { owner: string; repo: string; branch?: string; path: string },
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const media = await fetchGitHubMedia(params);
    if (!media) {
      next(AppError.notFound("GitHub media not found"));
      return;
    }
    res.setHeader("Content-Type", media.contentType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(media.buffer);
  } catch (error) {
    next(error);
  }
};

router.get("/github", async (req: Request, res: Response, next: NextFunction) => {
  const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
  if (rawUrl) {
    const parsed = parseGitHubRawUrl(rawUrl);
    if (!parsed) {
      next(AppError.badRequest("Invalid GitHub raw URL"));
      return;
    }
    await sendMedia(parsed, res, next);
    return;
  }

  const owner = typeof req.query.owner === "string" ? req.query.owner : "";
  const repo = typeof req.query.repo === "string" ? req.query.repo : "";
  const branch = typeof req.query.branch === "string" ? req.query.branch : "main";
  const path = typeof req.query.path === "string" ? req.query.path : "";
  await sendMedia({ owner, repo, branch, path }, res, next);
});

router.get(/^\/github\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/, async (req: Request, res: Response, next: NextFunction) => {
  const owner = decodeURIComponent(req.params[0] || "");
  const repo = decodeURIComponent(req.params[1] || "");
  const branch = decodeURIComponent(req.params[2] || "main");
  const path = (req.params[3] || "").split("/").map(decodeURIComponent).join("/");
  await sendMedia({ owner, repo, branch, path }, res, next);
});

export default router;
