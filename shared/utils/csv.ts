import type { RequestHandler, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { AuthUser } from "../types/express";
import { AppError } from "./AppError";
import { getAuthUser } from "./request";

export interface CsvColumn<T = Record<string, unknown>> {
  header: string;
  value: (row: T) => unknown;
}

const ADMIN_ROLES = new Set(["admin", "dev_admin", "devadmin", "dev admin", "superadmin", "administrator"]);

/** Checks whether the authenticated user holds admin privileges. */
export const ensureAdminCsvAccess = (req: { user?: AuthUser }): void => {
  const user = getAuthUser(req);
  const role = String(user.role || "").toLowerCase().trim();
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const isAdmin =
    ADMIN_ROLES.has(role) ||
    role.includes("admin") ||
    perms.includes("Full_Access") ||
    perms.includes("*");
  if (!isAdmin) {
    throw AppError.forbidden("Only admin users can export CSV files");
  }
};

/** Normalizes a Mongoose document or plain object into a plain record. */
export const toPlainRow = (row: unknown): Record<string, unknown> => {
  if (!row || typeof row !== "object") return {};
  const maybeDoc = row as { toObject?: () => Record<string, unknown> };
  return typeof maybeDoc.toObject === "function" ? maybeDoc.toObject() : (row as Record<string, unknown>);
};

const matchesVendorToken = (ref: unknown, target: string): boolean => {
  if (!ref) return false;
  if (typeof ref === "string") return ref.trim().toLowerCase() === target;
  if (typeof ref === "object") {
    const obj = ref as Record<string, unknown>;
    return [obj._id, obj.id, obj.userId, obj.email, obj.mobile, obj.fullname, obj.name]
      .some((v) => v !== undefined && v !== null && String(v).trim().toLowerCase() === target);
  }
  return String(ref).trim().toLowerCase() === target;
};

const matchesRowVendor = (row: Record<string, unknown>, target: string): boolean => {
  const assignees = [row.vendorBy, row.VendorBy, row.vendorId, row.vendor, row.vendorByName].filter(Boolean);
  const refs = assignees.length
    ? assignees
    : [row.createdBy, row.createdby, row.creator, row.userId, row.createdByName].filter(Boolean);
  return refs.some((ref) => matchesVendorToken(ref, target));
};

/** Extracts an array of plain records from a service list or paged response, optionally scoped by vendor filter. */
export const extractExportRows = (
  result: unknown,
  key: string,
  query?: { vendorBy?: unknown; vendorId?: unknown; vendor?: unknown }
): Record<string, unknown>[] => {
  const rawList = Array.isArray(result)
    ? result
    : result && typeof result === "object" && Array.isArray((result as Record<string, unknown>)[key])
      ? ((result as Record<string, unknown>)[key] as unknown[])
      : [];
  const rows = rawList.map(toPlainRow);
  const vendorTarget = String(query?.vendorBy || query?.vendorId || query?.vendor || "").trim().toLowerCase();
  return vendorTarget && vendorTarget !== "all" ? rows.filter((r) => matchesRowVendor(r, vendorTarget)) : rows;
};

/** Formats a populated user reference or string into a readable label. */
export const csvUserLabel = (ref: unknown): string => {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  if (typeof ref === "object") {
    const u = ref as Record<string, unknown>;
    return String(u.fullname || u.name || u.email || u.mobile || u.id || "");
  }
  return String(ref);
};

/** Formats a populated category reference or string into a readable label. */
export const csvCategoryLabel = (ref: unknown): string => {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  if (typeof ref === "object") {
    const c = ref as Record<string, unknown>;
    return String(c.categoryName || c.name || c.title || c.id || "");
  }
  return String(ref);
};

/** Formats a Date or ISO value consistently for CSV cells. */
export const csvDateValue = (value: unknown): string => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
};

const formatCell = (value: unknown): string => {
  if (value === undefined || value === null) return "";
  let raw: string;
  if (value instanceof Date) {
    raw = value.toISOString();
  } else if (Array.isArray(value)) {
    raw = value
      .map((item) => {
        if (item === undefined || item === null) return "";
        if (typeof item === "object") return JSON.stringify(item);
        return String(item);
      })
      .filter(Boolean)
      .join(", ");
  } else if (typeof value === "object") {
    raw = JSON.stringify(value);
  } else {
    raw = String(value);
  }
  const clean = raw.replace(/\r?\n/g, " ");
  return /[",]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
};

/** Serializes rows and column definitions to a UTF-8 CSV string with BOM. */
export const toCsv = <T>(rows: T[], columns: CsvColumn<T>[]): string => {
  const headerLine = columns.map((col) => formatCell(col.header)).join(",");
  const dataLines = rows.map((row) => columns.map((col) => formatCell(col.value(row))).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
};

/** Writes CSV download headers and payload onto an Express response. */
export const sendCsvResponse = (res: Response, filename: string, csv: string): void => {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  res.status(200).send(csv);
};

/** Creates an Express GET handler that verifies admin role and streams a CSV response. */
export const createCsvExportHandler =
  <Q = Record<string, unknown>>(
    filename: string,
    exporter: (query: Q) => Promise<string>
  ): RequestHandler<ParamsDictionary, unknown, never, Q> =>
  async (req, res, next) => {
    try {
      ensureAdminCsvAccess(req);
      const csv = await exporter(req.query);
      sendCsvResponse(res, filename, csv);
    } catch (error) {
      next(error);
    }
  };
