import { HTTP_STATUS } from "../../../../../shared/constants";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { createCsvBulkUploadHandler, createStreamingCsvHandler, resolveUserObjectId, successResponse, toBool } from "../../../../../shared/utils";
import type { DeleteQuery, LeadBody, LeadListQuery, SeverityBody } from "./lead.types";
import * as service from "./lead.service";
import { validateCreateLead, validateUpdateLead } from "./lead.validation";

export const createLead: ApiHandler<EmptyParams, LeadBody> = async (req, res, next) => {
  try {
    validateCreateLead(req.body ?? {});
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const rawCreator = raw.createdBy || raw.userId || req.user?.id;
    const creator = (await resolveUserObjectId(rawCreator)) || (typeof rawCreator === "string" ? rawCreator : undefined);
    const data = await service.createLead(req.body ?? {}, creator);
    successResponse(res, data, "Lead created", HTTP_STATUS.CREATED);
  } catch (error) {
    next(error);
  }
};

export const getLeads: ApiHandler<EmptyParams, never, LeadListQuery> = async (req, res, next) => {
  try {
    const data = await service.getLeads(req.query);
    successResponse(res, data, "Leads fetched");
  } catch (error) {
    next(error);
  }
};

export const getLeadById: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const data = await service.getLeadById(req.params.id);
    successResponse(res, data, "Lead fetched");
  } catch (error) {
    next(error);
  }
};

export const updateLead: ApiHandler<IdParams, LeadBody> = async (req, res, next) => {
  try {
    validateUpdateLead(req.body ?? {});
    const data = await service.updateLead(req.params.id, req.body ?? {});
    successResponse(res, data, "Lead updated");
  } catch (error) {
    next(error);
  }
};

export const updateLeadSeverity: ApiHandler<IdParams, SeverityBody> = async (req, res, next) => {
  try {
    const data = await service.updateLeadSeverity(req.params.id, req.body?.severity);
    successResponse(res, data, "Lead severity updated");
  } catch (error) {
    next(error);
  }
};

export const deleteLead: ApiHandler<IdParams, never, DeleteQuery> = async (req, res, next) => {
  try {
    const data = await service.deleteLead(req.params.id, toBool(req.query.permanent));
    successResponse(res, data, "Lead deleted");
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteLeads: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const payload =
      Array.isArray(req.body) || typeof req.body === "string"
        ? req.body
        : {
            ...(req.query ?? {}),
            ...(req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {}),
          };
    const data = await service.bulkDeleteLeads(payload);
    successResponse(res, data, "Leads deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const exportLeadsCsv = createStreamingCsvHandler<LeadListQuery>("leads.csv", service.prepareLeadsCsvExport);
export const bulkUploadLeadsCsv = createCsvBulkUploadHandler("Lead", service.bulkUploadLeadsCsv);
