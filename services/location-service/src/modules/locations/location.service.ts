import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Location } from "../../../../../shared/models";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  CREATOR_POPULATE,
  exactCi,
  identifierFilter,
  isPermanent,
  logger,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveHrField,
  resolveUserObjectId,
  resolveVendorField,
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
];

const INITIAL_LOCATION_SEED = [
  { id: "LOC-001", city: "Paris", title: "Paris: Seine River Sightseeing Evening Cruise with Champagne", address: "Port de la Bourdonnais, Paris", pinLabel: "4.5", mapType: "pill", lat: 48.8602, lng: 2.2932, rating: 4.5, image: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=240&q=80" },
  { id: "LOC-002", city: "Paris", title: "Seine River Sightseeing Guided Cruise Vedettes du Pont Neuf", address: "Square du Vert-Galant, Pont Neuf", pinLabel: "Pont Neuf", mapType: "landmark", lat: 48.8571, lng: 2.3414, rating: 4.2, image: "https://images.unsplash.com/photo-1499856871958-5b9627545d1a?auto=format&fit=crop&w=240&q=80" },
  { id: "LOC-003", city: "Paris", title: "Sainte-Chapelle Small Group Guided Tour", address: "10 Bd du Palais, Île de la Cité", pinLabel: "4.7", mapType: "pill", lat: 48.8554, lng: 2.345, rating: 4.7, image: "https://images.unsplash.com/photo-1549144511-f099e773c147?auto=format&fit=crop&w=240&q=80" },
  { id: "LOC-004", city: "Paris", title: "Louvre Museum Tour Mona Lisa & Iconic Masterpieces", address: "Rue de Rivoli, 75001 Paris", pinLabel: "Louvre Museum", mapType: "landmark", lat: 48.8606, lng: 2.3376, rating: 4.7, image: "https://images.unsplash.com/photo-1565099824688-e93eb20fe622?auto=format&fit=crop&w=240&q=80" },
  { id: "LOC-005", city: "Paris", title: "Paris: Louvre Museum Entry & Seine River Cruise with Photos", address: "2 Bd du Palais, Paris", pinLabel: "Conciergerie", mapType: "landmark", lat: 48.856, lng: 2.3455, rating: 3.9, image: "https://images.unsplash.com/photo-1511739001486-6bfe10ce785f?auto=format&fit=crop&w=240&q=80" },
  { id: "LOC-006", city: "Paris", title: "Palais-Royal Gardens & Cour d'Honneur Architecture Walk", address: "8 Rue de Montpensier, Paris", pinLabel: "Palais-Royal", mapType: "landmark", lat: 48.8635, lng: 2.3371, rating: 4.8, image: "https://images.unsplash.com/photo-1550340499-a6c60fc8287c?auto=format&fit=crop&w=240&q=80" },
];

const findLocation = async (identifier: string) => {
  const loc = await Location.findOne(
    identifierFilter(identifier, (v) => [{ title: exactCi(v) }])
  );
  if (!loc) throw AppError.notFound("Location not found");
  return loc;
};

export const seedInitialLocations = async (force = false, createdBy?: string) => {
  const count = await Location.countDocuments();
  if (count > 0 && !force) return { message: `Locations already seeded (${count})`, count };

  const creatorId = await resolveUserObjectId(createdBy);
  for (const item of INITIAL_LOCATION_SEED) {
    await Location.findOneAndUpdate(
      { id: item.id },
      { ...item, isActive: true, isDeleted: false, createdBy: creatorId ?? null },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
  }
  cache.invalidate(CACHE_NS);
  logger.info(`LOCATIONS_SEEDED: ${INITIAL_LOCATION_SEED.length} records`);
  return { message: `Seeded ${INITIAL_LOCATION_SEED.length} locations`, count: INITIAL_LOCATION_SEED.length };
};

export const createLocation = async (data: LocationBody, authUserId?: string) => {
  const title = str(data.title);
  const city = str(data.city) || "Paris";
  const creatorId = await resolveUserObjectId(str(data.createdBy) || authUserId);
  const vendorById = await resolveVendorField(data);
  const hrById = await resolveHrField(data);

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
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isDeleted: data.isDeleted !== undefined ? toBool(data.isDeleted) : false,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
    hrBy: hrById ?? null,
  });

  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_CREATED, { entityId: location.id, actorId: creatorId?.toString() });
  logger.info(`LOCATION_CREATED: ${location.title} (${location.id})`);
  return location.populate(POPULATE);
};

export const getLocations = async (query: LocationListQuery = {}) => {
  const cacheKey = cache.makeKey(CACHE_NS, { ...query });
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(query.search, ["id", "title", "city", "address", "pinLabel"]),
  };
  if (query.city) filter.city = exactCi(str(query.city));

  const paging = readPagination(query, 50, false);
  const base = Location.find(filter).populate(POPULATE).sort({ createdAt: -1 });
  const [locations, total] = await Promise.all([
    (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
    paging.isPaginated ? Location.countDocuments(filter) : Promise.resolve(0),
  ]);

  const result = paging.isPaginated ? pagedResult("locations", locations, total, paging) : locations;
  cache.set(cacheKey, result);
  return result;
};

export const getLocationById = async (identifier: string) =>
  (await findLocation(identifier)).populate(POPULATE);

export const updateLocation = async (identifier: string, data: LocationBody) => {
  const location = await findLocation(identifier);

  if (data.title !== undefined) location.title = str(data.title);
  if (data.city !== undefined) location.city = str(data.city);
  if (data.address !== undefined) location.address = str(data.address);
  if (data.pinLabel !== undefined) location.pinLabel = str(data.pinLabel);
  if (data.lat !== undefined) location.lat = Number(data.lat);
  if (data.lng !== undefined) location.lng = Number(data.lng);
  if (data.rating !== undefined && data.rating !== "") location.rating = Number(data.rating);
  if (data.mapType !== undefined) location.mapType = data.mapType === "pill" ? "pill" : "landmark";
  if (data.image !== undefined) location.image = str(data.image);
  const vendorById = await resolveVendorField(data);
  if (vendorById !== undefined) location.vendorBy = vendorById;
  const hrById = await resolveHrField(data);
  if (hrById !== undefined) location.hrBy = hrById;
  if (data.isActive !== undefined) location.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) location.isDeleted = toBool(data.isDeleted);

  await location.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_UPDATED, { entityId: location.id });
  logger.info(`LOCATION_UPDATED: ${location.title} (${location.id})`);
  return location.populate(POPULATE);
};

export const deleteLocation = async (identifier: string, permanent: boolean) => {
  const location = await findLocation(identifier);

  if (permanent) {
    await Location.deleteOne({ _id: location._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { entityId: location.id, metadata: { permanent: true } });
    return { message: "Location permanently deleted", id: location.id };
  }

  location.isDeleted = true;
  await location.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { entityId: location.id });
  return { message: "Location moved to trash", id: location.id };
};

export const bulkDeleteLocations = async (body: unknown) => {
  const filter = bulkFilter(readBulkIds(body, "locationIds"));

  if (isPermanent(body)) {
    const result = await Location.deleteMany(filter);
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { metadata: { count: result.deletedCount, permanent: true } });
    return { message: `${result.deletedCount} locations permanently deleted`, deletedCount: result.deletedCount };
  }

  const result = await Location.updateMany(filter, { $set: { isDeleted: true } });
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.LOCATION_DELETED, { metadata: { count: result.modifiedCount } });
  return { message: `${result.modifiedCount} locations moved to trash`, modifiedCount: result.modifiedCount };
};
