import type { ParamsDictionary } from "express-serve-static-core";
import type { ApiHandler, EmptyParams, IdParams } from "../../../../../shared/types/http";
import { successResponse } from "../../../../../shared/utils";
import type {
  HostingerDnsUpdateBody,
  HostingerMetricsQuery,
  HostingerWebsitesQuery,
} from "./hostinger.types";
import * as service from "./hostinger.service";
import {
  validateDnsUpdateBody,
  validateDomainParam,
  validateVpsAction,
  validateVpsIdParam,
} from "./hostinger.validation";

interface DomainParams extends ParamsDictionary {
  domain: string;
}

interface VpsActionParams extends ParamsDictionary {
  id: string;
  action: string;
}

const readTokenOverride = (req: {
  header: (name: string) => string | undefined;
  query?: object;
}) => {
  const tokenQuery = (req.query as { token?: unknown } | undefined)?.token;
  return req.header("x-hostinger-token") || (typeof tokenQuery === "string" ? tokenQuery : undefined);
};

const readProjectId = (req: {
  header: (name: string) => string | undefined;
  query?: object;
}) => {
  const projectQuery = (req.query as { projectId?: unknown } | undefined)?.projectId;
  return req.header("x-project-id") || (typeof projectQuery === "string" ? projectQuery : undefined);
};

export const getStatus: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getStatus(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger configuration status fetched");
  } catch (error) {
    next(error);
  }
};

export const getOverview: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getOverview(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger overview fetched");
  } catch (error) {
    next(error);
  }
};

export const getDomains: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getDomains(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger domains fetched");
  } catch (error) {
    next(error);
  }
};

export const getDomainDetails: ApiHandler<DomainParams> = async (req, res, next) => {
  try {
    const domain = validateDomainParam(req.params.domain);
    const data = await service.getDomainDetails(domain, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger domain details fetched");
  } catch (error) {
    next(error);
  }
};

export const getDnsZone: ApiHandler<DomainParams> = async (req, res, next) => {
  try {
    const domain = validateDomainParam(req.params.domain);
    const data = await service.getDnsZone(domain, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger DNS records fetched");
  } catch (error) {
    next(error);
  }
};

export const updateDnsZone: ApiHandler<DomainParams, HostingerDnsUpdateBody> = async (req, res, next) => {
  try {
    const domain = validateDomainParam(req.params.domain);
    validateDnsUpdateBody(req.body);
    const data = await service.updateDnsZone(domain, req.body, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger DNS records updated");
  } catch (error) {
    next(error);
  }
};

export const getWebsites: ApiHandler<EmptyParams, never, HostingerWebsitesQuery> = async (req, res, next) => {
  try {
    const data = await service.getWebsites(req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger websites fetched");
  } catch (error) {
    next(error);
  }
};

export const getWebsiteAnalytics: ApiHandler<DomainParams> = async (req, res, next) => {
  try {
    const domain = validateDomainParam(req.params.domain);
    const data = await service.getWebsiteAnalytics(domain, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger website telemetry fetched");
  } catch (error) {
    next(error);
  }
};

export const getOrders: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getOrders(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger orders fetched");
  } catch (error) {
    next(error);
  }
};

export const getSubscriptions: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getSubscriptions(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger subscriptions fetched");
  } catch (error) {
    next(error);
  }
};

export const getVirtualMachines: ApiHandler = async (req, res, next) => {
  try {
    const data = await service.getVirtualMachines(readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger virtual machines fetched");
  } catch (error) {
    next(error);
  }
};

export const getVirtualMachineDetails: ApiHandler<IdParams> = async (req, res, next) => {
  try {
    const id = validateVpsIdParam(req.params.id);
    const data = await service.getVirtualMachineDetails(id, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger virtual machine details fetched");
  } catch (error) {
    next(error);
  }
};

export const getVirtualMachineMetrics: ApiHandler<IdParams, never, HostingerMetricsQuery> = async (
  req,
  res,
  next
) => {
  try {
    const id = validateVpsIdParam(req.params.id);
    const data = await service.getVirtualMachineMetrics(id, req.query, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, "Hostinger virtual machine metrics fetched");
  } catch (error) {
    next(error);
  }
};

export const controlVirtualMachine: ApiHandler<VpsActionParams> = async (req, res, next) => {
  try {
    const id = validateVpsIdParam(req.params.id);
    const action = validateVpsAction(req.params.action);
    const data = await service.controlVirtualMachine(id, action, readTokenOverride(req), readProjectId(req));
    successResponse(res, data, `Virtual machine ${action} initiated`);
  } catch (error) {
    next(error);
  }
};
