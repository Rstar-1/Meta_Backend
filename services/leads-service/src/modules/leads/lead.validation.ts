import { LEAD_SEVERITIES } from "../../../../../shared/models";
import { AppError, str } from "../../../../../shared/utils";
import type { LeadBody } from "./lead.types";

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

export const validateCreateLead = (data: Partial<LeadBody>): void => {
  const name = str(data.name || data.leadFullName || data.fullName);
  const mobile = str(data.mobile || data.mobileNumber || data.phone || data.contactNumber);
  if (!name) {
    throw AppError.badRequest("Lead Full Name is required");
  }
  if (!mobile) {
    throw AppError.badRequest("Mobile Number is required");
  }

  const email = str(data.email || data.emailAddress);
  if (email && !EMAIL_REGEX.test(email)) {
    throw AppError.badRequest("Invalid email address format");
  }

  if (data.severity !== undefined && str(data.severity)) {
    const severity = str(data.severity).toLowerCase();
    if (!(LEAD_SEVERITIES as readonly string[]).includes(severity)) {
      throw AppError.badRequest(`Severity must be one of: ${LEAD_SEVERITIES.join(", ")}`);
    }
  }
};

export const validateUpdateLead = (data: Partial<LeadBody>): void => {
  const email = data.email ?? data.emailAddress;
  if (email !== undefined && str(email) && !EMAIL_REGEX.test(str(email))) {
    throw AppError.badRequest("Invalid email address format");
  }

  if (data.severity !== undefined && str(data.severity)) {
    const severity = str(data.severity).toLowerCase();
    if (!(LEAD_SEVERITIES as readonly string[]).includes(severity)) {
      throw AppError.badRequest(`Severity must be one of: ${LEAD_SEVERITIES.join(", ")}`);
    }
  }
};
