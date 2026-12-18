import mongoose, { type Schema } from "mongoose";
import { AppError } from "./AppError";

export type Filter = Record<string, unknown>;

/* ================= MONGOOSE SCHEMA HELPERS ================= */
export const aliasVirtual = (schema: Schema, virtualName: string, path: string): void => {
  schema
    .virtual(virtualName)
    .get(function () {
      return this.get(path);
    })
    .set(function (value: unknown) {
      this.set(path, value);
    });
};

export const withVirtuals = {
  timestamps: true,
  versionKey: "__v",
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
} as const;

/* ================= VALUE PARSING & TYPE GUARDS ================= */
export const toBool = (value: unknown): boolean =>
  value === true || value === "true" || value === 1 || value === "1";

export const str = (value: unknown): string =>
  value === undefined || value === null ? "" : String(value).trim();

export const toNumber = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const isObjectId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const exactCi = (value: string) => ({
  $regex: `^${escapeRegex(value)}$`,
  $options: "i",
});

export const containsCi = (value: string) => ({
  $regex: escapeRegex(value),
  $options: "i",
});

export const parseList = <T = string>(field: unknown): T[] => {
  if (Array.isArray(field)) return field as T[];
  if (typeof field === "string" && field.trim()) {
    try {
      const parsed: unknown = JSON.parse(field);
      if (Array.isArray(parsed)) return parsed as T[];
    } catch {
      /* not JSON - fallback to comma-separated */
    }
    return field
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean) as T[];
  }
  return [];
};

export const parseAddress = (address: unknown): string[] => {
  if (!address) return [];
  if (typeof address === "string") {
    try {
      const parsed: unknown = JSON.parse(address);
      if (Array.isArray(parsed)) {
        return parsed
          .map((a: unknown) =>
            typeof a === "object" && a !== null
              ? Object.values(a).map(String).map((s) => s.trim()).filter(Boolean).join(", ")
              : String(a).trim()
          )
          .filter(Boolean);
      }
    } catch {}
    const trimmed = address.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(address)) {
    return address
      .map((a: unknown) =>
        typeof a === "object" && a !== null
          ? Object.values(a).map(String).map((s) => s.trim()).filter(Boolean).join(", ")
          : String(a).trim()
      )
      .filter(Boolean);
  }
  return [];
};

export const parseSocial = (social: unknown): Record<string, string>[] => {
  if (!social) return [];
  let raw = social;
  if (typeof social === "string") {
    try {
      raw = JSON.parse(social);
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) {
    return raw
      .map((item: unknown) => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        if ("field" in obj && "value" in obj) {
          const k = String(obj.field || "").trim();
          const v = String(obj.value || "").trim();
          return k ? { [k]: v } : null;
        }
        const entries = Object.entries(obj);
        const firstEntry = entries[0];
        if (firstEntry) {
          const [k, v] = firstEntry;
          const cleanK = String(k || "").trim();
          const cleanV = String(v ?? "").trim();
          return cleanK ? { [cleanK]: cleanV } : null;
        }
        return null;
      })
      .filter(Boolean) as Record<string, string>[];
  }
  if (typeof raw === "object" && raw !== null) {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, v]) => {
        const cleanK = String(k || "").trim();
        const cleanV = String(v ?? "").trim();
        return cleanK ? { [cleanK]: cleanV } : null;
      })
      .filter(Boolean) as Record<string, string>[];
  }
  return [];
};

export const parseJsonObject = <T extends object>(value: unknown): T | null => {
  if (!value) return null;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" ? (parsed as T) : null;
    } catch {
      return null;
    }
  }
  return typeof value === "object" ? (value as T) : null;
};

export const mergeObjects = <T extends object>(
  oldObj?: T | null,
  newObj?: Partial<T> | null
): T => ({ ...(oldObj ?? {}), ...(newObj ?? {}) }) as T;

/* ================= QUERY FILTERS ================= */
export interface ListQuery {
  page?: string | number;
  limit?: string | number;
  lastId?: string;
  search?: string;
  isDeleted?: string | boolean;
  isActive?: string | boolean;
  lite?: string | boolean;
  userId?: string;
  createdBy?: string;
  vendorBy?: string;
  vendorId?: string;
  mobile?: string;
  vendorMobile?: string;
  vendor?: string;
}

export const baseListFilter = (
  query: Pick<ListQuery, "isDeleted" | "isActive">
): Filter => {
  const filter: Filter = {};
  if (query.isDeleted === undefined) filter.isDeleted = false;
  else if (query.isDeleted !== "all") filter.isDeleted = toBool(query.isDeleted);
  if (query.isActive !== undefined) filter.isActive = toBool(query.isActive);
  return filter;
};

export const searchFilter = (
  search: string | undefined,
  fields: readonly string[]
): Filter => {
  const term = str(search);
  return term ? { $or: fields.map((field) => ({ [field]: containsCi(term) })) } : {};
};

export const identifierFilter = (
  identifier: string,
  extra: (value: string) => Filter[] = () => []
): Filter => {
  const value = str(identifier);
  if (!value) throw AppError.badRequest("Identifier is required");
  return {
    $or: isObjectId(value)
      ? [{ _id: new mongoose.Types.ObjectId(value) }, { id: value }]
      : [{ id: value }, ...extra(value)],
  };
};

/* ================= BULK ACTIONS ================= */
export interface BulkDeleteBody {
  ids?: unknown;
  permanent?: unknown;
  force?: unknown;
  [key: string]: unknown;
}

const extractIdValue = (item: unknown): string => {
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    return str(
      obj._id ?? obj.id ?? obj.roleId ?? obj.userId ?? obj.leadId ?? obj.projectId ?? obj.value ?? obj.key ?? obj.rolename ?? obj.name
    );
  }
  return str(item);
};

const IGNORED_BULK_KEYS = new Set([
  "permanent",
  "force",
  "isPermanent",
  "isDeleted",
  "isActive",
  "confirm",
  "type",
  "action",
  "mode",
]);

export const readBulkIds = (body: unknown, altKey = "ids"): string[] => {
  let payload: unknown = body;
  if (typeof payload === "string" && payload.trim()) {
    try {
      payload = JSON.parse(payload);
    } catch {
      /* treat as raw id or comma-separated list */
    }
  }

  let source: unknown;
  if (Array.isArray(payload)) {
    source = payload;
  } else if (typeof payload === "string") {
    source = payload;
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const nested =
      obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
        ? (obj.data as Record<string, unknown>)
        : undefined;

    const candidateKeys = [
      "ids",
      "ids[]",
      altKey,
      `${altKey}[]`,
      "roleIds",
      "role_ids",
      "userIds",
      "user_ids",
      "leadIds",
      "lead_ids",
      "projectIds",
      "project_ids",
      "selectedIds",
      "selectedRoleIds",
      "selectedProjectIds",
      "selected",
      "deleteIds",
      "bulkIds",
      "targetIds",
      "items",
      "roles",
      "users",
      "leads",
      "projects",
      "keys",
      "rows",
      "id",
    ];

    for (const key of candidateKeys) {
      if (obj[key] !== undefined && obj[key] !== null) {
        source = obj[key];
        break;
      }
      if (nested && nested[key] !== undefined && nested[key] !== null) {
        source = nested[key];
        break;
      }
    }
    if (source === undefined && Array.isArray(obj.data)) {
      source = obj.data;
    }
    if (source === undefined) {
      for (const [k, v] of Object.entries(obj)) {
        if (IGNORED_BULK_KEYS.has(k) || v === undefined || v === null) continue;
        if (Array.isArray(v) || (typeof v === "string" && v.trim())) {
          source = v;
          break;
        }
      }
    }
    if (source === undefined && nested) {
      for (const [k, v] of Object.entries(nested)) {
        if (IGNORED_BULK_KEYS.has(k) || v === undefined || v === null) continue;
        if (Array.isArray(v) || (typeof v === "string" && v.trim())) {
          source = v;
          break;
        }
      }
    }
  }

  const rawList: unknown[] = Array.isArray(source)
    ? source
    : typeof source === "string"
    ? parseList<unknown>(source)
    : source !== undefined && source !== null
    ? [source]
    : [];

  const ids = Array.from(
    new Set(rawList.map(extractIdValue).filter((v) => v && v !== "[object Object]"))
  );
  if (ids.length === 0) throw AppError.badRequest("No IDs provided for bulk delete");
  return ids;
};

export const isPermanent = (body: unknown): boolean =>
  !!body &&
  typeof body === "object" &&
  !Array.isArray(body) &&
  (toBool((body as BulkDeleteBody).permanent) || toBool((body as BulkDeleteBody).force));

export const bulkFilter = (ids: string[], extraFields: readonly string[] = []): Filter => ({
  $or: [
    { _id: { $in: ids.filter(isObjectId).map((id) => new mongoose.Types.ObjectId(id)) } },
    { id: { $in: ids } },
    ...extraFields.map((field) => ({ [field]: { $in: ids } })),
  ],
});

/* ================= SEQUENTIAL IDS ================= */
export const nextSequentialId = async (
  collection: string,
  prefix: string
): Promise<string> => {
  const pattern = new RegExp(`^${escapeRegex(prefix)}-(\\d+)$`);
  try {
    if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
      const docs = await mongoose.connection
        .collection(collection)
        .find({ id: { $regex: pattern } }, { projection: { id: 1 }, maxTimeMS: 5000 })
        .toArray();
      const existingIds = new Set(docs.map((d) => String(d.id)));
      const max = docs.reduce((acc, doc) => {
        const match = typeof doc.id === "string" ? pattern.exec(doc.id) : null;
        return match?.[1] ? Math.max(acc, Number.parseInt(match[1], 10)) : acc;
      }, 0);
      let next = max + 1;
      let candidate = `${prefix}-${String(next).padStart(Math.max(3, String(next).length), "0")}`;
      while (existingIds.has(candidate)) {
        next++;
        candidate = `${prefix}-${String(next).padStart(Math.max(3, String(next).length), "0")}`;
      }
      return candidate;
    }
  } catch {
    /* fallback to timestamp sequential id */
  }
  return `${prefix}-${Date.now().toString().slice(-6)}`;
};

export const applyListIndexes = (schema: Schema): void => {
  schema.index({ isDeleted: 1, createdAt: -1 });
  schema.index({ isDeleted: 1, isActive: 1, createdAt: -1 });
  schema.index({ vendorBy: 1, isDeleted: 1, createdAt: -1 });
  schema.index({ createdBy: 1, isDeleted: 1, createdAt: -1 });
};

export const applySequentialId = (
  schema: Schema,
  prefix: string,
  collection: string
): void => {
  schema.pre("validate", async function () {
    const current: unknown = this.get("id");
    if (typeof current !== "string" || !current.trim()) {
      this.set("id", await nextSequentialId(collection, prefix));
    }
  });
};
