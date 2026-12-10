import { AppError, str } from "../../../../../shared/utils";
import type { LocationBody } from "./location.types";

const validateCoord = (val: unknown, name: string): number => {
  const num = Number(val);
  if (val === undefined || val === null || val === "" || !Number.isFinite(num)) {
    throw AppError.badRequest(`${name} must be a valid number`);
  }
  return num;
};

export const validateCreateLocation = (data: LocationBody): void => {
  if (!str(data.title)) throw AppError.badRequest("Location title is required");
  if (!str(data.city)) throw AppError.badRequest("City is required");
  validateCoord(data.lat, "Latitude");
  validateCoord(data.lng, "Longitude");
};

export const validateUpdateLocation = (data: LocationBody): void => {
  if (data.title !== undefined && !str(data.title)) throw AppError.badRequest("Location title cannot be empty");
  if (data.city !== undefined && !str(data.city)) throw AppError.badRequest("City cannot be empty");
  if (data.lat !== undefined) validateCoord(data.lat, "Latitude");
  if (data.lng !== undefined) validateCoord(data.lng, "Longitude");
};
