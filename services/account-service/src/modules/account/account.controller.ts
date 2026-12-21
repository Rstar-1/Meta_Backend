import { Router } from "express";
import { HTTP_STATUS } from "../../../../../shared/constants";
import { authMiddleware, handleFormData } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { getAuthUser, successResponse } from "../../../../../shared/utils";
import * as service from "./account.service";

export const createAccountRouter = (key: service.AccountEntityKey) => {
  const label = service.ACCOUNT_ENTITIES[key].label;
  const router = Router();
  router.use(authMiddleware);

  const list: ApiHandler = async (req, res, next) => {
    try {
      const data = await service.listAccountEntities(key, req.query as Record<string, unknown>);
      successResponse(res, data, `${label}s fetched`);
    } catch (error) {
      next(error);
    }
  };

  const getById: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const data = await service.getAccountEntityById(key, req.params.id);
      successResponse(res, data, `${label} fetched`);
    } catch (error) {
      next(error);
    }
  };

  const create: ApiHandler = async (req, res, next) => {
    try {
      const data = await service.createAccountEntity(
        key,
        (req.body || {}) as Record<string, unknown>,
        getAuthUser(req).id
      );
      successResponse(res, data, `${label} created`, HTTP_STATUS.CREATED);
    } catch (error) {
      next(error);
    }
  };

  const update: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const data = await service.updateAccountEntity(
        key,
        req.params.id,
        (req.body || {}) as Record<string, unknown>
      );
      successResponse(res, data, `${label} updated`);
    } catch (error) {
      next(error);
    }
  };

  const remove: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const perm =
        req.query.permanent === "true" ||
        (req.body as { permanent?: unknown } | undefined)?.permanent === true;
      const data = await service.deleteAccountEntity(key, req.params.id, perm);
      successResponse(res, data, `${label} deleted`);
    } catch (error) {
      next(error);
    }
  };

  const bulkRemove: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
    try {
      const data = await service.bulkDeleteAccountEntities(key, req.body);
      successResponse(res, data, `${label}s deleted successfully`);
    } catch (error) {
      next(error);
    }
  };

  const markPaid: ApiHandler<IdParams> = async (req, res, next) => {
    try {
      const data = await service.markInvoicePaid(req.params.id, getAuthUser(req).id);
      successResponse(res, data, "Invoice marked paid and Income transaction recorded");
    } catch (error) {
      next(error);
    }
  };

  router.get("/", list);
  router.post("/bulk-delete", handleFormData, bulkRemove);
  router.delete("/bulk-delete", handleFormData, bulkRemove);
  router.post("/", handleFormData, create);
  if (key === "invoices") router.post("/:id/mark-paid", markPaid);
  router.get("/:id", getById);
  router.put("/:id", handleFormData, update);
  router.patch("/:id", handleFormData, update);
  router.delete("/:id", remove);

  return router;
};
