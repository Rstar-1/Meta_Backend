import mongoose from "mongoose";
import { ENV } from "../../../../../shared/config/env";
import { SCHEDULE_PRIORITIES, Schedule } from "../../../../../shared/models";
import type { AuthUser } from "../../../../../shared/types/express";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  CREATOR_POPULATE,
  emitRealtimeEvent,
  exactCi,
  generateToken,
  identifierFilter,
  isPermanent,
  logger,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveUserObjectId,
  resolveVendorField,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";

const CACHE_NS = "schedules";

const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];

const readScheduleVendorInput = (data: Record<string, unknown>): Record<string, unknown> => {
  const payloadObj = data.payload && typeof data.payload === "object" ? (data.payload as Record<string, unknown>) : undefined;
  return {
    vendorBy: data.vendorBy ?? payloadObj?.vendorBy,
    VendorBy: data.VendorBy ?? payloadObj?.VendorBy,
  };
};

const CATEGORY_TARGETS: Record<string, { url: string; path: string; entityType: string }> = {
  products: { url: ENV.PRODUCT_SERVICE_URL, path: "/api/products", entityType: "Product" },
  product: { url: ENV.PRODUCT_SERVICE_URL, path: "/api/products", entityType: "Product" },
  "products category": { url: ENV.PRODUCT_SERVICE_URL, path: "/api/product-categories", entityType: "ProductCategory" },
  "product category": { url: ENV.PRODUCT_SERVICE_URL, path: "/api/product-categories", entityType: "ProductCategory" },
  blog: { url: ENV.BLOG_SERVICE_URL, path: "/api/blogs", entityType: "Blog" },
  blogs: { url: ENV.BLOG_SERVICE_URL, path: "/api/blogs", entityType: "Blog" },
  "blog category": { url: ENV.BLOG_SERVICE_URL, path: "/api/blog-categories", entityType: "BlogCategory" },
  "blogs category": { url: ENV.BLOG_SERVICE_URL, path: "/api/blog-categories", entityType: "BlogCategory" },
  seo: { url: ENV.SEO_SERVICE_URL, path: "/api/seo", entityType: "SEO" },
  leads: { url: ENV.LEADS_SERVICE_URL, path: "/api/leads", entityType: "Lead" },
  lead: { url: ENV.LEADS_SERVICE_URL, path: "/api/leads", entityType: "Lead" },
};

const emitScheduleUpdate = (doc: InstanceType<typeof Schedule>, action: string, targetEntityType?: string): void => {
  cache.invalidate(CACHE_NS);
  const targetUserIds = [doc.createdBy, doc.vendorBy].filter(Boolean).map(String);
  const targetRoles = ["admin", String(doc.role || "vendor").toLowerCase().trim()];
  const payload = { id: doc.id, _id: String(doc._id), publishStatus: doc.publishStatus, category: doc.category, publishedEntityId: doc.publishedEntityId };
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Schedule", action, targetUserIds, targetRoles, data: payload });
  if (targetEntityType && doc.publishStatus === "Published") {
    void emitRealtimeEvent({ event: "realtime:update", entityType: targetEntityType, action: "created", targetUserIds, targetRoles, data: payload });
  }
};

let workerRunning = false;

const normalizePriority = (val: unknown): (typeof SCHEDULE_PRIORITIES)[number] => {
  const low = str(val).toLowerCase();
  return (SCHEDULE_PRIORITIES as readonly string[]).includes(low)
    ? (low as (typeof SCHEDULE_PRIORITIES)[number])
    : "medium";
};

const parseScheduledDate = (val: unknown): Date => {
  const d = val ? new Date(String(val)) : new Date();
  if (Number.isNaN(d.getTime())) throw AppError.badRequest("Valid scheduledAt date & time is required");
  return d;
};

const executePublish = async (doc: InstanceType<typeof Schedule>) => {
  const target = CATEGORY_TARGETS[doc.category.toLowerCase().trim()];
  if (!target) {
    doc.publishStatus = "Published";
    doc.publishedAt = doc.publishedAt || new Date();
    doc.publishError = "";
    await doc.save();
    emitScheduleUpdate(doc, "published");
    return doc;
  }

  const actorId = doc.createdBy ? String(doc.createdBy) : "6b0137ed6c60bbb7f740d4c4";
  const serviceToken = generateToken(
    {
      id: actorId,
      role: doc.actorRole || doc.role.toLowerCase() || "vendor",
      permissions: ["*"],
    },
    ENV.JWT_SECRET,
    "5m"
  );

  const rawPayload = doc.payload && typeof doc.payload === "object" ? (doc.payload as Record<string, unknown>) : {};
  const postBody: Record<string, unknown> = {
    ...rawPayload,
    ...(doc.createdBy ? { createdBy: String(doc.createdBy) } : {}),
    ...(doc.vendorBy && !rawPayload.vendorBy ? { vendorBy: String(doc.vendorBy) } : {}),
  };

  try {
    const res = await fetch(`${target.url}${target.path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceToken}`,
      },
      body: JSON.stringify(postBody),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await res.json().catch(() => ({}))) as { message?: string; data?: { _id?: unknown; id?: unknown } };
    if (!res.ok) {
      doc.publishStatus = "Failed";
      doc.publishError = json.message || `Publish failed with status ${res.status}`;
      await doc.save();
      emitScheduleUpdate(doc, "publish_failed");
      logger.warn(`SCHEDULE_PUBLISH_FAILED [${doc.id}]: ${doc.publishError}`);
      return doc;
    }

    doc.publishStatus = "Published";
    doc.publishedAt = new Date();
    doc.publishedEntityId = String(json.data?._id || json.data?.id || "");
    doc.publishError = "";
    await doc.save();
    emitScheduleUpdate(doc, "published", target.entityType);
    logger.info(`SCHEDULE_PUBLISHED [${doc.id}] -> ${target.path} (${doc.publishedEntityId})`);
    return doc;
  } catch (err) {
    doc.publishStatus = "Failed";
    doc.publishError = err instanceof Error ? err.message : String(err);
    await doc.save();
    emitScheduleUpdate(doc, "publish_failed");
    logger.warn(`SCHEDULE_PUBLISH_ERROR [${doc.id}]: ${doc.publishError}`);
    return doc;
  }
};

export const processDueSchedules = async (): Promise<void> => {
  if (workerRunning || mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return;
  workerRunning = true;
  try {
    const dueList = await Schedule.find({
      isDeleted: false,
      isActive: true,
      publishStatus: "Scheduled",
      scheduledAt: { $lte: new Date() },
    }).limit(20);

    for (const item of dueList) {
      const claimed = await Schedule.findOneAndUpdate(
        { _id: item._id, publishStatus: "Scheduled" },
        { $set: { publishStatus: "Published", publishedAt: new Date() } },
        { new: true }
      );
      if (claimed) await executePublish(claimed);
    }
  } finally {
    workerRunning = false;
  }
};

export const publishScheduleById = async (identifier: string) => {
  const doc = await Schedule.findOne({ ...identifierFilter(identifier), isDeleted: false });
  if (!doc) throw AppError.notFound("Schedule not found");
  const updated = await executePublish(doc);
  return updated.populate(POPULATE);
};

export const getSchedules = async (query: Record<string, unknown> = {}) => {
  if (toBool(query.countsOnly)) {
    return cache.wrap(CACHE_NS, { countsOnly: true }, async () => {
      const grouped = await Schedule.aggregate<{ _id: { role?: string; isDeleted?: boolean }; count: number }>([
        {
          $group: {
            _id: { role: { $toLower: { $ifNull: ["$role", "vendor"] } }, isDeleted: { $toBool: "$isDeleted" } },
            count: { $sum: 1 },
          },
        },
      ]);
      const counts: Record<string, { active: number; trash: number }> = {};
      for (const row of grouped) {
        const key = String(row._id?.role || "vendor").toLowerCase();
        if (!counts[key]) counts[key] = { active: 0, trash: 0 };
        if (row._id?.isDeleted) counts[key].trash += row.count;
        else counts[key].active += row.count;
      }
      return { counts };
    });
  }

  void processDueSchedules().catch(() => {});

  return cache.wrap(CACHE_NS, { ...query }, async () => {
    const filter: Filter = {
      ...baseListFilter(query),
      ...searchFilter(str(query.search), ["id", "title", "role", "category", "description", "publishStatus"]),
    };
    if (query.role && str(query.role).toLowerCase() !== "all") {
      filter.role = exactCi(str(query.role));
    }
    if (query.category && str(query.category).toLowerCase() !== "all") {
      filter.category = exactCi(str(query.category));
    }
    if (query.publishStatus && str(query.publishStatus).toLowerCase() !== "all") {
      filter.publishStatus = str(query.publishStatus);
    }

    const isLite = toBool(query.lite);
    const paging = readPagination(query, 20, false);
    const base = isLite
      ? Schedule.find(filter)
          .select("id title role category priority scheduledAt publishStatus publishedAt isActive isDeleted createdBy vendorBy payload.vendorBy payload.VendorBy")
          .sort({ scheduledAt: -1, createdAt: -1 })
      : Schedule.find(filter)
          .populate(POPULATE)
          .sort({ scheduledAt: -1, createdAt: -1 });

    const [rawSchedules, total] = await Promise.all([
      (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
      paging.isPaginated ? Schedule.countDocuments(filter) : Promise.resolve(0),
    ]);

    const schedules = isLite
      ? rawSchedules.map((s) => ({ ...s, __lite: true }))
      : rawSchedules;

    return paging.isPaginated ? pagedResult("schedules", schedules, total, paging) : schedules;
  });
};

export const getScheduleById = async (identifier: string) => {
  const doc = await Schedule.findOne(identifierFilter(identifier)).populate(POPULATE);
  if (!doc) throw AppError.notFound("Schedule not found");
  return doc;
};

export const createSchedule = async (data: Record<string, unknown>, authUser?: AuthUser) => {
  const title = str(data.title);
  if (!title) throw AppError.badRequest("Task title is required");

  const scheduledAt = parseScheduledDate(data.scheduledAt);
  const isActive = data.isActive !== undefined ? toBool(data.isActive) : true;
  const creatorId = await resolveUserObjectId(data.createdBy ?? authUser?.id);
  const vendorById = await resolveVendorField(readScheduleVendorInput(data));
  const actorRole = str(authUser?.role || data.actorRole || data.role).toLowerCase() || "vendor";

  const created = await Schedule.create({
    title,
    role: str(data.role) || "Vendor",
    category: str(data.category) || "Products",
    priority: normalizePriority(data.priority),
    scheduledAt,
    description: str(data.description),
    payload: data.payload && typeof data.payload === "object" ? data.payload : {},
    publishStatus: isActive ? "Scheduled" : "Paused",
    actorRole,
    isActive,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
  });

  if (isActive && scheduledAt.getTime() <= Date.now()) {
    await processDueSchedules().catch(() => {});
  }

  const fresh = await Schedule.findById(created._id).populate(POPULATE);
  const result = fresh || created;
  emitScheduleUpdate(result, "created");
  return result;
};

export const updateSchedule = async (identifier: string, data: Record<string, unknown>) => {
  const doc = await Schedule.findOne(identifierFilter(identifier));
  if (!doc) throw AppError.notFound("Schedule not found");

  if (data.title !== undefined) doc.title = str(data.title) || doc.title;
  if (data.role !== undefined) doc.role = str(data.role) || doc.role;
  if (data.category !== undefined) doc.category = str(data.category) || doc.category;
  if (data.priority !== undefined) doc.priority = normalizePriority(data.priority);
  if (data.description !== undefined) doc.description = str(data.description);
  if (data.scheduledAt !== undefined) doc.scheduledAt = parseScheduledDate(data.scheduledAt);
  if (data.payload !== undefined && typeof data.payload === "object") doc.payload = data.payload;
  const vendorById = await resolveVendorField(readScheduleVendorInput(data));
  if (vendorById !== undefined) doc.vendorBy = vendorById;
  if (data.isDeleted !== undefined) doc.isDeleted = toBool(data.isDeleted);
  if (data.isActive !== undefined) doc.isActive = toBool(data.isActive);

  if (!doc.isActive) {
    doc.publishStatus = "Paused";
  } else if (doc.publishStatus !== "Published" || data.scheduledAt !== undefined) {
    if (doc.scheduledAt.getTime() > Date.now()) {
      doc.publishStatus = "Scheduled";
      doc.publishError = "";
    } else if (doc.publishStatus !== "Published") {
      doc.publishStatus = "Scheduled";
    }
  }

  await doc.save();

  if (doc.isActive && doc.publishStatus === "Scheduled" && doc.scheduledAt.getTime() <= Date.now()) {
    await processDueSchedules().catch(() => {});
  }

  const fresh = await Schedule.findById(doc._id).populate(POPULATE);
  const result = fresh || doc;
  emitScheduleUpdate(result, "updated");
  return result;
};

export const deleteSchedule = async (identifier: string, permanent = false) => {
  const doc = await Schedule.findOne(identifierFilter(identifier));
  if (!doc) throw AppError.notFound("Schedule not found");
  if (permanent || doc.isDeleted) {
    await Schedule.deleteOne({ _id: doc._id });
    emitScheduleUpdate(doc, "deleted");
    return { id: doc.id, deleted: true, permanent: true };
  }
  doc.isDeleted = true;
  await doc.save();
  emitScheduleUpdate(doc, "deleted");
  return doc;
};

export const bulkDeleteSchedules = async (body: unknown) => {
  const ids = readBulkIds(body, "ids");
  if (!ids.length) throw AppError.badRequest("No schedule IDs provided");
  const filter = bulkFilter(ids);
  if (isPermanent(body)) {
    const res = await Schedule.deleteMany(filter);
    cache.invalidate(CACHE_NS);
    void emitRealtimeEvent({
      event: "realtime:update",
      entityType: "Schedule",
      action: "bulk_deleted",
      targetRoles: ["admin", "vendor", "manager", "hr", "accountant"],
      data: { ids, permanent: true },
    });
    return { deletedCount: res.deletedCount, permanent: true };
  }
  const res = await Schedule.updateMany(filter, { isDeleted: true });
  cache.invalidate(CACHE_NS);
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "Schedule",
    action: "bulk_deleted",
    targetRoles: ["admin", "vendor", "manager", "hr", "accountant"],
    data: { ids, permanent: false },
  });
  return { deletedCount: res.modifiedCount, permanent: false };
};
