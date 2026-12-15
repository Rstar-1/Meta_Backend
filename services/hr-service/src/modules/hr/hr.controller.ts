import { Router } from "express";
import { HTTP_STATUS } from "../../../../../shared/constants";
import { authMiddleware, fileUrl, handleFormData, upload } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import * as service from "./hr.service";

const withImage = (body: unknown, file: Express.Multer.File | undefined) => {
  const image = fileUrl(file);
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  return { ...raw, ...(image ? { image } : {}) };
};

export const createHrRouter = (key: "companies" | "employees") => {
  const label = service.HR_ENTITIES[key].label;
  const router = Router();
  router.use(authMiddleware);

  const list: ApiHandler = async (req, res, next) => {
    try {
      const data = await service.listHrEntities(key, req.query as Record<string, unknown>);
      successResponse(res, data, `${label}s fetched`);
    } catch (error) { next(error); }
  };

  const getById: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const data = await service.getHrEntityById(key, req.params.id);
      successResponse(res, data, `${label} fetched`);
    } catch (error) { next(error); }
  };

  const create: ApiHandler = async (req, res, next) => {
    try {
      const body = withImage(req.body, req.file);
      const data = await service.createHrEntity(key, body, getAuthUser(req).id);
      successResponse(res, data, `${label} created`, HTTP_STATUS.CREATED);
    } catch (error) { next(error); }
  };

  const update: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const body = withImage(req.body, req.file);
      const data = await service.updateHrEntity(key, req.params.id, body);
      successResponse(res, data, `${label} updated`);
    } catch (error) { next(error); }
  };

  const remove: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const perm = req.query.permanent === "true" || (req.body as { permanent?: unknown } | undefined)?.permanent === true;
      const data = await service.deleteHrEntity(key, req.params.id, perm);
      successResponse(res, data, `${label} deleted`);
    } catch (error) { next(error); }
  };

  const bulkRemove: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
    try {
      const data = await service.bulkDeleteHrEntities(key, req.body);
      successResponse(res, data, `${label}s deleted successfully`);
    } catch (error) { next(error); }
  };

  const sendOffer: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const data = await service.sendCandidateOffer(req.params.id, (req.body || {}) as Record<string, unknown>);
      successResponse(res, data, "Offer letter sent");
    } catch (error) { next(error); }
  };

  router.get("/", list);
  router.post("/bulk-delete", handleFormData, bulkRemove);
  router.delete("/bulk-delete", handleFormData, bulkRemove);
  router.post("/", upload.single("image"), create);
  if (key === "employees") router.post("/:id/offer-letter", sendOffer);
  router.get("/:id", getById);
  router.put("/:id", upload.single("image"), update);
  router.patch("/:id", upload.single("image"), update);
  router.delete("/:id", remove);

  return router;
};
