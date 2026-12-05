import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { HTTP_STATUS } from "../constants";
import type { ApiResponse } from "../types/http";
import { errorResponse } from "../utils/response";
import { FILE_TYPE_ERROR } from "./upload.middleware";

/** Handles Multer and file-type validation errors before falling back to errorMiddleware. */
export const uploadErrorMiddleware = (
  err: unknown,
  _req: Request,
  res: Response<ApiResponse>,
  next: NextFunction
): void => {
  if (err instanceof MulterError || (err instanceof Error && err.message === FILE_TYPE_ERROR)) {
    errorResponse(res, err.message, HTTP_STATUS.BAD_REQUEST);
    return;
  }
  next(err);
};
