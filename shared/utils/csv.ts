import type { Request, RequestHandler, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import mongoose from "mongoose";
import { HTTP_STATUS } from "../constants";
import { User } from "../models/User.model";
import type { AuthUser } from "../types/express";
import { AppError } from "./AppError";
import { exactCi, type Filter } from "./helpers";
import { logger } from "./logger";
import { appendAndFilter, buildCreatedAtCursorFilter } from "./pagination";
import { getAuthUser } from "./request";
import { successResponse } from "./response";
import { resolveUserObjectId } from "./role.helpers";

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

export interface CsvStreamBatchResult<T = Record<string, unknown>> {
  rows: T[];
  lastAnchor?: { _id: mongoose.Types.ObjectId; createdAt?: Date | string };
}

export interface CsvStreamContext {
  signal: AbortSignal;
  isDisconnected: () => boolean;
}

const writeChunkWithBackpressure = async (
  res: Response,
  chunk: string,
  isDisconnected: () => boolean
): Promise<boolean> => {
  if (isDisconnected() || res.destroyed || res.writableEnded) return false;
  const ok = res.write(chunk);
  if (!ok) {
    if (isDisconnected() || res.destroyed) return false;
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        res.off("drain", onDrain);
        res.off("close", onClose);
        res.off("error", onError);
      };
      const onDrain = () => {
        cleanup();
        resolve();
      };
      const onClose = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      res.once("drain", onDrain);
      res.once("close", onClose);
      res.once("error", onError);
    });
  }
  return !isDisconnected() && !res.destroyed;
};

/** Creates a legacy buffered Express GET CSV handler. */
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

/**
 * Streams a CSV export in cursor batches with backpressure handling, client disconnect
 * detection, and abnormal socket destruction if an error occurs after headers are sent.
 */
export const createStreamingCsvHandler =
  <Q = Record<string, unknown>, T = Record<string, unknown>>(
    filename: string,
    prepare: (
      query: Q,
      req: { user?: AuthUser }
    ) => Promise<{
      columns: CsvColumn<T>[];
      nextBatch: (
        cursorClause: Filter | null,
        batchSize: number,
        ctx: CsvStreamContext
      ) => Promise<CsvStreamBatchResult<T>>;
      batchSize?: number;
      sortDirection?: 1 | -1;
    }>
  ): RequestHandler<ParamsDictionary, unknown, never, Q> =>
  async (req: Request<ParamsDictionary, unknown, never, Q>, res: Response, next) => {
    const controller = new AbortController();
    let disconnected = false;
    const markDisconnected = () => {
      if (!res.writableEnded) {
        disconnected = true;
        controller.abort();
      }
    };
    req.on("aborted", markDisconnected);
    res.on("close", markDisconnected);

    try {
      ensureAdminCsvAccess(req);
      const { columns, nextBatch, batchSize = 500, sortDirection = -1 } = await prepare(req.query, req);
      if (disconnected || res.destroyed) return;

      const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
      res.setHeader("Cache-Control", "no-store");

      const headerLine = `\uFEFF${columns.map((col) => formatCell(col.header)).join(",")}`;
      if (!(await writeChunkWithBackpressure(res, headerLine, () => disconnected))) return;

      let cursorClause: Filter | null = null;
      while (!disconnected && !res.destroyed) {
        const { rows, lastAnchor } = await nextBatch(cursorClause, batchSize, {
          signal: controller.signal,
          isDisconnected: () => disconnected || res.destroyed,
        });
        if (disconnected || res.destroyed || rows.length === 0) break;

        const lines = rows.map((row) => columns.map((col) => formatCell(col.value(row))).join(","));
        const chunk = `\r\n${lines.join("\r\n")}`;
        if (!(await writeChunkWithBackpressure(res, chunk, () => disconnected))) return;

        if (rows.length < batchSize || !lastAnchor?._id) break;
        cursorClause = buildCreatedAtCursorFilter(lastAnchor.createdAt, lastAnchor._id, sortDirection);
      }

      if (!disconnected && !res.destroyed && !res.writableEnded) {
        res.end();
      }
    } catch (error) {
      if (disconnected) return;
      if (!res.headersSent) {
        next(error);
        return;
      }
      logger.error(
        `CSV_STREAM_ERROR (${filename}): ${error instanceof Error ? error.message : String(error)}`
      );
      if (!res.destroyed) {
        res.destroy(error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      req.off("aborted", markDisconnected);
      res.off("close", markDisconnected);
    }
  };

/** Runs batched cursor queries over a Mongoose model for streaming CSV exports without unbounded memory use. */
export const createModelBatchFetcher = <T extends Record<string, unknown>>(params: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: mongoose.Model<any>;
  baseFilter: Filter;
  populate?: string | string[] | mongoose.PopulateOptions | mongoose.PopulateOptions[];
  sortDirection?: 1 | -1;
  mapRows?: (rows: T[]) => Promise<T[]> | T[];
}) => {
  const dir = params.sortDirection ?? -1;
  const sortObj: Record<string, 1 | -1> = { createdAt: dir, _id: dir };
  return async (
    cursorClause: Filter | null,
    batchSize: number,
    ctx: CsvStreamContext
  ): Promise<CsvStreamBatchResult<T>> => {
    if (ctx.isDisconnected()) return { rows: [] };
    const filter: Filter = { ...params.baseFilter };
    if (Array.isArray(params.baseFilter.$and)) {
      filter.$and = [...(params.baseFilter.$and as Filter[])];
    }
    appendAndFilter(filter, cursorClause);
    const q = params.model.find(filter).sort(sortObj).limit(batchSize);
    const raw = (await (params.populate ? q.populate(params.populate as mongoose.PopulateOptions[]).lean() : q.lean())) as T[];
    const rows = params.mapRows && raw.length ? await params.mapRows(raw) : raw;
    const last = raw[raw.length - 1] as { _id?: unknown; createdAt?: Date | string } | undefined;
    const lastAnchor =
      last?._id && mongoose.Types.ObjectId.isValid(String(last._id))
        ? { _id: new mongoose.Types.ObjectId(String(last._id)), createdAt: last.createdAt }
        : undefined;
    return { rows, lastAnchor };
  };
};

const parseCsvMatrix = (csvText: string): string[][] => {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((v) => v.trim() !== "")) rows.push(row);
  }
  return rows;
};

/** Parses CSV text (including UTF-8 BOM and quoted fields) into keyed row objects. */
export const parseCsvRecords = (csvText: string): Record<string, string>[] => {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return [];
  const headers = matrix[0]!.map((h) => h.trim());
  return matrix.slice(1).map((cols) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) record[header] = (cols[idx] ?? "").trim();
    });
    return record;
  });
};

/** Normalizes arbitrary CSV/Excel headers via an alias map and converts "Yes"/"No" booleans cleanly. */
export const mapCsvRow = (
  raw: Record<string, unknown>,
  aliasMap: Record<string, string>,
  booleanKeys: readonly string[] = ["isActive", "stockStatus", "isTrending", "noindex"]
): Record<string, unknown> => {
  const mapped: Record<string, unknown> = {};
  const boolSet = new Set(booleanKeys);
  for (const [k, v] of Object.entries(raw)) {
    const norm = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    const target = aliasMap[norm] || k.trim();
    if (!target) continue;
    if (boolSet.has(target) && typeof v === "string") {
      const low = v.trim().toLowerCase();
      if (["yes", "true", "1", "active"].includes(low)) mapped[target] = true;
      else if (["no", "false", "0", "inactive"].includes(low)) mapped[target] = false;
      else if (low !== "") mapped[target] = v;
      continue;
    }
    mapped[target] = typeof v === "string" ? v.trim() : v;
  }
  return mapped;
};

/** Resolves a vendor reference from CSV (ObjectId, USR ID, email, mobile, or full name). */
export const resolveCsvVendor = async (rawVendor: unknown): Promise<string | undefined> => {
  const clean = String(rawVendor ?? "").trim();
  if (!clean) return undefined;
  const direct = await resolveUserObjectId(clean);
  if (direct) return direct;
  const user = await User.findOne({
    $or: [{ fullname: exactCi(clean) }, { name: exactCi(clean) }] as Filter[],
    isDeleted: false,
  })
    .select("_id")
    .lean();
  return user?._id ? String(user._id) : undefined;
};

/** Processes parsed CSV rows sequentially (to keep sequential IDs collision-free) and aggregates results. */
export const runCsvBulkUpload = async <T>(
  rows: Record<string, unknown>[],
  createOne: (row: Record<string, unknown>, index: number) => Promise<T>
) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw AppError.badRequest("CSV file is empty or has no data rows");
  }
  const items: T[] = [];
  const errors: Array<{ row: number; message: string }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    try {
      const created = await createOne(rows[i]!, i);
      items.push(created);
    } catch (error) {
      errors.push({
        row: i + 2,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return {
    totalRows: rows.length,
    createdCount: items.length,
    failedCount: errors.length,
    items,
    errors,
  };
};

/** Creates an Express POST handler that validates admin role, parses uploaded CSV, and runs the importer. */
export const createCsvBulkUploadHandler =
  <T>(
    label: string,
    importer: (rows: Record<string, unknown>[], userId?: string) => Promise<{
      totalRows: number;
      createdCount: number;
      failedCount: number;
      items: T[];
      errors: Array<{ row: number; message: string }>;
    }>
  ): RequestHandler =>
  async (req, res, next) => {
    try {
      ensureAdminCsvAccess(req);
      let rows: Record<string, unknown>[] = [];
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (req.file?.buffer) {
        rows = parseCsvRecords(req.file.buffer.toString("utf-8"));
      } else if (typeof body.csv === "string") {
        rows = parseCsvRecords(body.csv);
      } else if (Array.isArray(body.rows)) {
        rows = body.rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"));
      }
      if (!rows.length) {
        throw AppError.badRequest("Please upload a valid CSV file with a header row and at least one data row");
      }
      const rawVendor = body.vendorBy ?? body.vendor ?? body.vendorId ?? body.VendorBy ?? body.Vendor;
      const defaultVendorId = rawVendor ? await resolveCsvVendor(rawVendor) : undefined;
      const rowsWithVendor = defaultVendorId ? rows.map((r) => ({ ...r, vendorBy: defaultVendorId })) : rows;
      const result = await importer(rowsWithVendor, getAuthUser(req).id);
      if (result.createdCount === 0 && result.errors.length > 0) {
        throw AppError.badRequest(`Bulk upload failed: ${result.errors[0]?.message || "Invalid CSV data"}`);
      }
      successResponse(
        res,
        result,
        `${result.createdCount} ${label}(s) uploaded successfully`,
        HTTP_STATUS.CREATED
      );
    } catch (error) {
      next(error);
    }
  };
