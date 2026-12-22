import type { NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";
import { uploadFileToGitHub, uploadBase64ToGitHub } from "../integrations/github";

const storage = multer.memoryStorage();

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "application/pdf",
];
export const FILE_TYPE_ERROR = "Only JPG, PNG, WEBP, GIF, SVG, and PDF allowed";

const multerInstance = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) return cb(new Error(FILE_TYPE_ERROR));
    cb(null, true);
  },
});

const processGitHubUploads = async (req: Request): Promise<void> => {
  const filesToUpload: Express.Multer.File[] = [];

  if (req.file) {
    filesToUpload.push(req.file);
  }

  if (req.files) {
    if (Array.isArray(req.files)) {
      filesToUpload.push(...req.files);
    } else {
      for (const field of Object.keys(req.files)) {
        const list = req.files[field];
        if (Array.isArray(list)) {
          filesToUpload.push(...list);
        }
      }
    }
  }

  if (filesToUpload.length === 0) return;

  await Promise.all(
    filesToUpload.map(async (file) => {
      const ghUrl = await uploadFileToGitHub(file);
      if (ghUrl) {
        (file as Express.Multer.File & { githubUrl?: string }).githubUrl = ghUrl;
      }
    })
  );
};

export const resolveBase64Images = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (req.body && typeof req.body === "object") {
      const name = String(req.body.name || req.body.productName || req.body.blogName || "img");
      const tasks: Promise<void>[] = [];

      if (typeof req.body.image === "string" && req.body.image.startsWith("data:image/")) {
        const rawImage = req.body.image;
        tasks.push(
          uploadBase64ToGitHub(rawImage, name).then((url) => {
            req.body.image = url;
          })
        );
      }

      if (Array.isArray(req.body.images)) {
        const rawImages = req.body.images as unknown[];
        tasks.push(
          Promise.all(
            rawImages.map((img, idx) =>
              typeof img === "string" && img.startsWith("data:image/")
                ? uploadBase64ToGitHub(img, `${name}-${idx}`)
                : Promise.resolve(img)
            )
          ).then((urls) => {
            req.body.images = urls;
          })
        );
      }

      for (const field of ["shopPhoto", "gstCertificate", "panCard", "avatar", "bannerImageUrl", "alternatelogo"]) {
        const rawField = req.body[field];
        if (typeof rawField === "string" && rawField.startsWith("data:image/")) {
          tasks.push(
            uploadBase64ToGitHub(rawField, `${name}-${field}`).then((url) => {
              req.body[field] = url;
            })
          );
        }
      }

      if (tasks.length) {
        await Promise.all(tasks);
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

export const upload = {
  single: (field: string): RequestHandler => (req: Request, res: Response, next: NextFunction): void => {
    multerInstance.single(field)(req, res, async (err) => {
      if (err) return next(err);
      try {
        await processGitHubUploads(req);
        await resolveBase64Images(req, res, () => {});
        next();
      } catch (e) {
        next(e);
      }
    });
  },
  fields: (fields: multer.Field[]): RequestHandler => (req: Request, res: Response, next: NextFunction): void => {
    multerInstance.fields(fields)(req, res, async (err) => {
      if (err) return next(err);
      try {
        await processGitHubUploads(req);
        await resolveBase64Images(req, res, () => {});
        next();
      } catch (e) {
        next(e);
      }
    });
  },
  array: (field: string, maxCount?: number): RequestHandler => (req: Request, res: Response, next: NextFunction): void => {
    multerInstance.array(field, maxCount)(req, res, async (err) => {
      if (err) return next(err);
      try {
        await processGitHubUploads(req);
        await resolveBase64Images(req, res, () => {});
        next();
      } catch (e) {
        next(e);
      }
    });
  },
  none: (): RequestHandler => multerInstance.none(),
};

export const fileUrl = (file: Express.Multer.File | undefined): string | undefined => {
  if (!file) return undefined;
  return (file as Express.Multer.File & { githubUrl?: string }).githubUrl;
};

export const handleFormData = (req: Request, res: Response, next: NextFunction): void => {
  if (req.is("multipart/form-data")) {
    multerInstance.none()(req, res, (err: unknown) => next(err));
    return;
  }
  next();
};

const csvMulter = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.originalname.toLowerCase().endsWith(".csv") ||
      ["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"].includes(file.mimetype);
    if (!ok) return cb(new Error("Only CSV files (.csv) are allowed"));
    cb(null, true);
  },
});

const SOCIAL_ALLOWED_TYPES = [
  ...ALLOWED_TYPES,
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/ogg",
  "video/mpeg",
];

const socialMulter = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!SOCIAL_ALLOWED_TYPES.includes(file.mimetype)) {
      return cb(new Error("Only images, PDFs, and MP4/WEBM/MOV/AVI/OGG videos are allowed"));
    }
    cb(null, true);
  },
});

export const uploadCmsMedia: RequestHandler = (req: Request, res: Response, next: NextFunction): void => {
  socialMulter.single("image")(req, res, async (err) => {
    if (err) return next(err);
    try {
      await processGitHubUploads(req);
      await resolveBase64Images(req, res, () => {});
      next();
    } catch (e) {
      next(e);
    }
  });
};

export const uploadSocialMedia: RequestHandler = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.is("multipart/form-data")) {
    next();
    return;
  }
  socialMulter.fields([
    { name: "media", maxCount: 1 },
    { name: "file", maxCount: 1 },
    { name: "files", maxCount: 10 },
    { name: "mediaFiles", maxCount: 10 },
  ])(req, res, async (err) => {
    if (err) return next(err);
    try {
      await processGitHubUploads(req);
      await resolveBase64Images(req, res, () => {});
      next();
    } catch (e) {
      next(e);
    }
  });
};

export const uploadCsv: RequestHandler = (req: Request, res: Response, next: NextFunction): void => {
  if (req.is("multipart/form-data")) {
    csvMulter.single("file")(req, res, (err: unknown) => next(err));
    return;
  }
  next();
};
