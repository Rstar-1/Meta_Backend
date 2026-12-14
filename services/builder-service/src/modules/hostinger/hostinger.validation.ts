import { AppError, str } from "../../../../../shared/utils";
import { VPS_POWER_ACTIONS } from "./hostinger.types";

export const validateDomainParam = (domain: unknown): string => {
  const clean = str(domain).toLowerCase();
  if (!clean || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) {
    throw AppError.badRequest("Valid domain name is required");
  }
  return clean;
};

export const validateVpsIdParam = (id: unknown): string => {
  const clean = str(id);
  if (!clean || !/^\d+$/.test(clean)) {
    throw AppError.badRequest("Valid numeric virtual machine ID is required");
  }
  return clean;
};

export const validateVpsAction = (action: unknown): (typeof VPS_POWER_ACTIONS)[number] => {
  const clean = str(action).toLowerCase();
  if (!(VPS_POWER_ACTIONS as readonly string[]).includes(clean)) {
    throw AppError.badRequest(`Action must be one of: ${VPS_POWER_ACTIONS.join(", ")}`);
  }
  return clean as (typeof VPS_POWER_ACTIONS)[number];
};

export const validateDnsUpdateBody = (body: unknown): void => {
  if (!body || typeof body !== "object" || !Array.isArray((body as { zone?: unknown }).zone)) {
    throw AppError.badRequest("DNS update requires a zone array");
  }
};
