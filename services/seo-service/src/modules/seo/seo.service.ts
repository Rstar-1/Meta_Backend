import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { SEO, type BreadcrumbInput } from "../../../../../shared/models";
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
  parseList,
  readBulkIds,
  readPagination,
  resolveUserObjectId,
  resolveVendorField,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";
import { SEO_SEED, SEO_SEED_IMAGE } from "./seo.seed";
import type { SeoBody, SeoListQuery } from "./seo.types";
import { validateSeoType } from "./seo.validation";

const CACHE_NS = "seo";
const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];

const parseBreadcrumbs = (value: unknown): BreadcrumbInput[] =>
  parseList<BreadcrumbInput>(value).filter((b) => b && typeof b === "object" && b.label && b.path);

const findSeo = async (identifier: string) => {
  const seo = await SEO.findOne(
    identifierFilter(identifier, (v) => [{ name: exactCi(v) }, { path: v }, { page: exactCi(v) }])
  );
  if (!seo) throw AppError.notFound("SEO configuration not found");
  return seo;
};

export const seedInitialSeo = async (force = false, createdBy?: string) => {
  const count = await SEO.countDocuments();
  if (count > 0 && !force) {
    return { message: `SEO collection already has ${count} records. Pass force=true to re-seed.`, count };
  }

  const creatorId = await resolveUserObjectId(createdBy);
  for (const item of SEO_SEED) {
    await SEO.findOneAndUpdate(
      { $or: [{ id: item.id }, { name: item.name }] },
      {
        ...item,
        page: item.name,
        image: SEO_SEED_IMAGE,
        noindex: false,
        isActive: true,
        isDeleted: false,
        createdBy: creatorId ?? null,
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
  }

  cache.invalidate(CACHE_NS);
  logger.info(`SEO_INITIAL_SEEDED: ${SEO_SEED.length} pages populated`);
  return { message: `Successfully seeded ${SEO_SEED.length} SEO records`, count: SEO_SEED.length };
};

export const createSeo = async (data: SeoBody, createdBy?: string) => {
  const name = str(data.name).toLowerCase();
  const path = str(data.path);
  if (!name) throw AppError.badRequest("Page name is required");
  if (!path) throw AppError.badRequest("URL path is required");

  const vendorById = await resolveVendorField(data);
  const existing = await SEO.findOne({ $or: [{ name }, { path }] });
  if (existing) {
    if (!existing.isDeleted) throw AppError.conflict(`SEO config for "${name}" or path "${path}" already exists`);
    existing.isDeleted = false;
    existing.isActive = data.isActive !== undefined ? toBool(data.isActive) : true;
    if (data.title !== undefined) existing.title = str(data.title);
    if (data.description !== undefined) existing.description = str(data.description);
    if (data.keywords !== undefined) existing.keywords = str(data.keywords);
    if (data.image !== undefined) existing.image = str(data.image);
    if (data.type !== undefined) existing.type = validateSeoType(data.type);
    if (data.noindex !== undefined) existing.noindex = toBool(data.noindex);
    if (data.breadcrumbs !== undefined) existing.set("breadcrumbs", parseBreadcrumbs(data.breadcrumbs));
    if (vendorById !== undefined) existing.vendorBy = vendorById;
    await existing.save();
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.SEO_CREATED, { entityId: existing.id });
    logger.info(`SEO_RESTORED_AND_UPDATED: ${existing.name} (${existing.id})`);
    return existing.populate(POPULATE);
  }

  const id = str(data.id);
  if (id && (await SEO.exists({ id }))) throw AppError.conflict(`SEO config with ID ${id} already exists`);

  const creatorId = await resolveUserObjectId(createdBy);
  const seo = await SEO.create({
    ...(id ? { id } : {}),
    name,
    page: str(data.page) || name,
    path,
    title: str(data.title),
    description: str(data.description),
    keywords: str(data.keywords),
    image: str(data.image),
    type: data.type ? validateSeoType(data.type) : "website",
    noindex: toBool(data.noindex),
    breadcrumbs: parseBreadcrumbs(data.breadcrumbs),
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
  });
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_CREATED, { entityId: seo.id });
  logger.info(`SEO_CREATED: ${seo.name} (${seo.id})`);
  return seo.populate(POPULATE);
};

export const getSeoList = async (query: SeoListQuery = {}) => {
  const cacheKey = cache.makeKey(CACHE_NS, { ...query });
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(query.search, ["id", "name", "page", "path", "title", "description", "keywords"]),
  };
  if (query.type) filter.type = str(query.type).toLowerCase();

  const paging = readPagination(query, 20, false);
  const base = SEO.find(filter).populate(POPULATE).sort({ createdAt: 1 });
  const [seos, total] = await Promise.all([
    (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
    paging.isPaginated ? SEO.countDocuments(filter) : Promise.resolve(0),
  ]);

  const result = paging.isPaginated ? pagedResult("seos", seos, total, paging) : seos;
  cache.set(cacheKey, result);
  return result;
};

export const getSeoById = async (identifier: string) =>
  (await findSeo(identifier)).populate(POPULATE);

export const getSeoByPage = async (pageName: string) => {
  const clean = str(pageName);
  if (!clean) throw AppError.badRequest("Page identifier is required");
  const seo = await SEO.findOne({
    $or: [{ name: exactCi(clean) }, { page: exactCi(clean) }, { id: clean }],
    isDeleted: false,
  }).populate(POPULATE);
  if (!seo) throw AppError.notFound(`SEO configuration for page "${clean}" not found`);
  return seo;
};

export const getSeoByPath = async (urlPath: unknown) => {
  const clean = str(urlPath);
  if (!clean) throw AppError.badRequest("URL path is required");
  const seo = await SEO.findOne({ path: clean, isDeleted: false }).populate(POPULATE);
  if (!seo) throw AppError.notFound(`SEO configuration for path "${clean}" not found`);
  return seo;
};

export const updateSeo = async (identifier: string, data: SeoBody) => {
  const seo = await findSeo(identifier);

  const name = str(data.name).toLowerCase();
  if (name) {
    if (await SEO.exists({ name, _id: { $ne: seo._id }, isDeleted: false })) {
      throw AppError.conflict(`SEO configuration with name "${name}" already exists`);
    }
    seo.name = name;
  }

  if (data.page !== undefined) seo.page = str(data.page);
  if (data.path !== undefined) seo.path = str(data.path);
  if (data.title !== undefined) seo.title = str(data.title);
  if (data.description !== undefined) seo.description = str(data.description);
  if (data.keywords !== undefined) seo.keywords = str(data.keywords);
  if (data.image !== undefined) seo.image = str(data.image);
  if (data.type !== undefined) seo.type = validateSeoType(data.type);
  if (data.noindex !== undefined) seo.noindex = toBool(data.noindex);
  if (data.breadcrumbs !== undefined) seo.set("breadcrumbs", parseBreadcrumbs(data.breadcrumbs));
  const vendorById = await resolveVendorField(data);
  if (vendorById !== undefined) seo.vendorBy = vendorById;
  if (data.isActive !== undefined) seo.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) seo.isDeleted = toBool(data.isDeleted);

  await seo.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_UPDATED, { entityId: seo.id });
  logger.info(`SEO_UPDATED: ${seo.name} (${seo.id})`);
  return seo.populate(POPULATE);
};

export const deleteSeo = async (identifier: string, permanent: boolean) => {
  const seo = await findSeo(identifier);

  if (permanent) {
    await SEO.deleteOne({ _id: seo._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { entityId: seo.id });
    logger.info(`SEO_PERMANENTLY_DELETED: ${seo.name} (${seo.id})`);
    return { message: "SEO configuration permanently deleted", id: seo.id };
  }

  seo.isDeleted = true;
  await seo.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { entityId: seo.id });
  logger.info(`SEO_SOFT_DELETED: ${seo.name} (${seo.id})`);
  return { message: "SEO configuration soft deleted", id: seo.id };
};

export const bulkDeleteSeo = async (body: unknown) => {
  const filter = bulkFilter(readBulkIds(body, "seoIds"), ["name"]);

  if (isPermanent(body)) {
    const result = await SEO.deleteMany(filter);
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { metadata: { count: result.deletedCount, permanent: true } });
    return { message: `${result.deletedCount} SEO configurations permanently deleted`, deletedCount: result.deletedCount };
  }

  const result = await SEO.updateMany(filter, { $set: { isDeleted: true } });
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { metadata: { count: result.modifiedCount } });
  return { message: `${result.modifiedCount} SEO configurations soft deleted`, modifiedCount: result.modifiedCount };
};
