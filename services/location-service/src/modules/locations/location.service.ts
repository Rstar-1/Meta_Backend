import mongoose from "mongoose";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Location } from "../../../../../shared/models";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  CREATOR_POPULATE,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isPermanent,
  logger,
  mergeScopeFilter,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveAccountantField,
  resolveHrField,
  resolveManagerField,
  resolveUserObjectId,
  resolveVendorField,
  resolveVendorScopeFilter,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";
import type { LocationBody, LocationListQuery } from "./location.types";

const CACHE_NS = "locations";
const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
  { path: "hrBy", select: CREATOR_POPULATE },
  { path: "managerBy", select: CREATOR_POPULATE },
  { path: "accountantBy", select: CREATOR_POPULATE },
];

const toIdStr = (val: unknown): string => {
  if (!val) return "";
  if (typeof val === "object" && val !== null && "_id" in val) return String((val as { _id?: unknown })._id || "");
  return String(val);
};

const emitLocationRealtime = (doc: Record<string, unknown>, action: string): void => {
  const targetUserIds = Array.from(
    new Set(
      [doc.createdBy, doc.vendorBy, doc.hrBy, doc.managerBy, doc.accountantBy]
        .map(toIdStr)
        .filter(Boolean),
    ),
  );
  const roleName = str(doc.role).toLowerCase();
  const targetRoles = Array.from(new Set(["admin", ...(roleName ? [roleName] : ["vendor"])]));
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "Location",
    action,
    targetUserIds,
    targetRoles,
    data: {
      id: doc.id,
      _id: doc._id ? String(doc._id) : undefined,
      role: roleName || "vendor",
      isDeleted: Boolean(doc.isDeleted),
    },
  });
};

const findLocation = async (identifier: string) => {
  const loc = await Location.findOne(
    identifierFilter(identifier, (v) => [{ title: exactCi(v) }])
  );
  if (!loc) throw AppError.notFound("Location not found");
  return loc;
};

export const createLocation = async (data: LocationBody, authUserId?: string) => {
  const title = str(data.title);
  const city = str(data.city) || "Paris";
  const [creatorId, vendorById, hrById, managerById, accountantById] = await Promise.all([
    resolveUserObjectId(str(data.createdBy) || authUserId),
    resolveVendorField(data),
    resolveHrField(data),
    resolveManagerField(data),
    resolveAccountantField(data),
  ]);

  const resolvedRole =
    str(data.role).toLowerCase() ||
    (hrById ? "hr" : managerById ? "manager" : accountantById ? "accountant" : "vendor");

  const location = await Location.create({
    ...(str(data.id) ? { id: str(data.id) } : {}),
    title,
    city,
    address: str(data.address) || city,
    pinLabel: str(data.pinLabel) || city,
    lat: Number(data.lat),
    lng: Number(data.lng),
    rating: data.rating !== undefined && data.rating !== "" ? Number(data.rating) : 4.5,
    mapType: data.mapType === "pill" ? "pill" : "landmark",
    image: str(data.image),
    role: resolvedRole,
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isDeleted: data.isDeleted !== undefined ? toBool(data.isDeleted) : false,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
    hrBy: hrById ?? null,
    managerBy: managerById ?? null,
    accountantBy: accountantById ?? null,
  });

  const populated = await location.populate(POPULATE);
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_CREATED, { entityId: location.id, actorId: creatorId?.toString() });
  emitLocationRealtime(populated.toJSON() as Record<string, unknown>, "created");
  logger.info(`LOCATION_CREATED: ${location.title} (${location.id})`);
  return populated;
};

export const getLocations = async (query: LocationListQuery = {}) =>
  cache.wrap(CACHE_NS, { ...query }, async () => {
    const filter: Filter = {
      ...baseListFilter(query),
      ...searchFilter(query.search, ["id", "title", "city", "address", "pinLabel"]),
    };
    if (query.city) filter.city = exactCi(str(query.city));
    if (query.role && str(query.role).toLowerCase() !== "all") {
      filter.role = str(query.role).toLowerCase();
    }

    const [vendorScope, hrId, managerId, accountantId] = await Promise.all([
      resolveVendorScopeFilter(query),
      query.hrBy ? resolveUserObjectId(query.hrBy) : Promise.resolve(undefined),
      query.managerBy ? resolveUserObjectId(query.managerBy) : Promise.resolve(undefined),
      query.accountantBy ? resolveUserObjectId(query.accountantBy) : Promise.resolve(undefined),
    ]);
    mergeScopeFilter(filter, vendorScope);

    const roleScopes: [string, string | undefined, unknown][] = [
      ["hrBy", hrId, query.hrBy],
      ["managerBy", managerId, query.managerBy],
      ["accountantBy", accountantId, query.accountantBy],
    ];
    for (const [field, oid, raw] of roleScopes) {
      if (!raw || str(raw).toLowerCase() === "all") continue;
      if (!oid) {
        mergeScopeFilter(filter, { _id: { $in: [] } });
      } else {
        const objId = new mongoose.Types.ObjectId(oid);
        mergeScopeFilter(filter, { $or: [{ [field]: objId }, { [field]: null, createdBy: objId }] });
      }
    }

    const paging = readPagination(query, 50, false);
    const base = Location.find(filter).populate(POPULATE).sort({ createdAt: -1 });
    const [locations, total] = await Promise.all([
      (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
      paging.isPaginated ? Location.countDocuments(filter) : Promise.resolve(0),
    ]);

    return paging.isPaginated ? pagedResult("locations", locations, total, paging) : locations;
  });

export const getLocationById = async (identifier: string) =>
  (await findLocation(identifier)).populate(POPULATE);

export const updateLocation = async (identifier: string, data: LocationBody) => {
  const [location, vendorById, hrById, managerById, accountantById] = await Promise.all([
    findLocation(identifier),
    resolveVendorField(data),
    resolveHrField(data),
    resolveManagerField(data),
    resolveAccountantField(data),
  ]);

  if (data.title !== undefined) location.title = str(data.title);
  if (data.city !== undefined) location.city = str(data.city);
  if (data.address !== undefined) location.address = str(data.address);
  if (data.pinLabel !== undefined) location.pinLabel = str(data.pinLabel);
  if (data.lat !== undefined) location.lat = Number(data.lat);
  if (data.lng !== undefined) location.lng = Number(data.lng);
  if (data.rating !== undefined && data.rating !== "") location.rating = Number(data.rating);
  if (data.mapType !== undefined) location.mapType = data.mapType === "pill" ? "pill" : "landmark";
  if (data.image !== undefined) location.image = str(data.image);
  if (data.role !== undefined && str(data.role)) location.role = str(data.role).toLowerCase();
  if (vendorById !== undefined) location.vendorBy = vendorById;
  if (hrById !== undefined) location.hrBy = hrById;
  if (managerById !== undefined) location.managerBy = managerById;
  if (accountantById !== undefined) location.accountantBy = accountantById;
  if (data.isActive !== undefined) location.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) location.isDeleted = toBool(data.isDeleted);

  await location.save();
  const populated = await location.populate(POPULATE);
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_UPDATED, { entityId: location.id });
  emitLocationRealtime(populated.toJSON() as Record<string, unknown>, "updated");
  logger.info(`LOCATION_UPDATED: ${location.title} (${location.id})`);
  return populated;
};

export const deleteLocation = async (identifier: string, permanent: boolean) => {
  const location = await findLocation(identifier);
  const snapshot = location.toJSON() as Record<string, unknown>;

  if (permanent) {
    await Location.deleteOne({ _id: location._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { entityId: location.id, metadata: { permanent: true } });
    emitLocationRealtime({ ...snapshot, isDeleted: true }, "deleted");
    return { message: "Location permanently deleted", id: location.id };
  }

  location.isDeleted = true;
  await location.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { entityId: location.id });
  emitLocationRealtime({ ...snapshot, isDeleted: true }, "deleted");
  return { message: "Location moved to trash", id: location.id };
};

export const bulkDeleteLocations = async (body: unknown) => {
  const filter = bulkFilter(readBulkIds(body, "locationIds"));

  if (isPermanent(body)) {
    const result = await Location.deleteMany(filter);
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { metadata: { count: result.deletedCount, permanent: true } });
    void emitRealtimeEvent({ event: "realtime:update", entityType: "Location", action: "deleted", broadcastAll: true, data: { count: result.deletedCount, permanent: true } });
    return { message: `${result.deletedCount} locations permanently deleted`, deletedCount: result.deletedCount };
  }

  const result = await Location.updateMany(filter, { $set: { isDeleted: true } });
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { metadata: { count: result.modifiedCount } });
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Location", action: "deleted", broadcastAll: true, data: { count: result.modifiedCount } });
  return { message: `${result.modifiedCount} locations moved to trash`, modifiedCount: result.modifiedCount };
};
