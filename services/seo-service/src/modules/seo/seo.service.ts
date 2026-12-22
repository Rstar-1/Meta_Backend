import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { SEO, type BreadcrumbInput } from "../../../../../shared/models";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  createModelBatchFetcher,
  CREATOR_POPULATE,
  csvDateValue,
  csvUserLabel,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isPermanent,
  logger,
  mapCsvRow,
  mergeScopeFilter,
  pagedResult,
  parseList,
  readBulkIds,
  readPagination,
  resolveCsvVendor,
  resolveUserObjectId,
  resolveVendorField,
  resolveVendorScopeFilter,
  runCsvBulkUpload,
  searchFilter,
  str,
  toBool,
  type CsvColumn,
  type Filter,
} from "../../../../../shared/utils";
import type { SeoBody, SeoListQuery } from "./seo.types";
import { validateSeoType } from "./seo.validation";

const emitSeoRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "SEO",
    action,
    broadcastAll: true,
    data,
  });
};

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

export const createSeo = async (data: SeoBody, createdBy?: string) => {
  const name = str(data.name).toLowerCase();
  const path = str(data.path);
  if (!name) throw AppError.badRequest("Page name is required");
  if (!path) throw AppError.badRequest("URL path is required");

  const vendorById = await resolveVendorField(data);
  const existing = await SEO.findOne({
    $or: [{ name }, { path }],
    vendorBy: vendorById ?? null,
  });
  if (existing) {
    if (!existing.isDeleted) throw AppError.conflict(`SEO config for "${name}" or path "${path}" already exists`);
    existing.isDeleted = false;
    existing.isActive = data.isActive !== undefined ? toBool(data.isActive) : true;
    if (data.page !== undefined) existing.page = str(data.page);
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
    emitSeoRealtime("updated", { id: existing.id });
    logger.info(`SEO_RESTORED_AND_UPDATED: ${existing.name} (${existing.id})`);
    return existing.populate(POPULATE);
  }

  const id = str(data.id);
  const [existingId, creatorId] = await Promise.all([
    id ? SEO.exists({ id }) : Promise.resolve(null),
    resolveUserObjectId(createdBy),
  ]);
  if (existingId) throw AppError.conflict(`SEO config with ID ${id} already exists`);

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
  emitSeoRealtime("created", { id: seo.id });
  logger.info(`SEO_CREATED: ${seo.name} (${seo.id})`);
  return seo.populate(POPULATE);
};

const buildSeoFilter = async (query: SeoListQuery = {}): Promise<Filter> => {
  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(query.search, ["id", "name", "page", "path", "title", "description", "keywords"]),
  };
  if (query.type) filter.type = str(query.type).toLowerCase();
  mergeScopeFilter(filter, await resolveVendorScopeFilter(query));
  return filter;
};

export const getSeoList = async (query: SeoListQuery = {}) =>
  cache.wrap(
    CACHE_NS,
    { ...query },
    async () => {
      const filter = await buildSeoFilter(query);

      const paging = readPagination(query, 20, false);
      const base = SEO.find(filter).populate(POPULATE).sort({ createdAt: 1 });
      const [seos, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? SEO.countDocuments(filter) : Promise.resolve(0),
      ]);

      return paging.isPaginated ? pagedResult("seos", seos, total, paging) : seos;
    },
    60
  );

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
  const [seo, vendorById] = await Promise.all([findSeo(identifier), resolveVendorField(data)]);

  const name = str(data.name).toLowerCase();
  if (name) {
    if (await SEO.exists({ name, vendorBy: vendorById !== undefined ? vendorById : (seo.vendorBy ?? null), _id: { $ne: seo._id }, isDeleted: false })) {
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
  if (vendorById !== undefined) seo.vendorBy = vendorById;
  if (data.isActive !== undefined) seo.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) seo.isDeleted = toBool(data.isDeleted);

  await seo.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_UPDATED, { entityId: seo.id });
  emitSeoRealtime("updated", { id: seo.id });
  logger.info(`SEO_UPDATED: ${seo.name} (${seo.id})`);
  return seo.populate(POPULATE);
};

export const deleteSeo = async (identifier: string, permanent: boolean) => {
  const seo = await findSeo(identifier);

  if (permanent) {
    await SEO.deleteOne({ _id: seo._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { entityId: seo.id });
    emitSeoRealtime("deleted", { id: seo.id, permanent: true });
    logger.info(`SEO_PERMANENTLY_DELETED: ${seo.name} (${seo.id})`);
    return { message: "SEO configuration permanently deleted", id: seo.id };
  }

  seo.isDeleted = true;
  await seo.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { entityId: seo.id });
  emitSeoRealtime("deleted", { id: seo.id, permanent: false });
  logger.info(`SEO_SOFT_DELETED: ${seo.name} (${seo.id})`);
  return { message: "SEO configuration soft deleted", id: seo.id };
};

export const bulkDeleteSeo = async (body: unknown) => {
  const filter = bulkFilter(readBulkIds(body, "seoIds"), ["name"]);

  if (isPermanent(body)) {
    const result = await SEO.deleteMany(filter);
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { metadata: { count: result.deletedCount, permanent: true } });
    emitSeoRealtime("deleted", { count: result.deletedCount, permanent: true });
    return { message: `${result.deletedCount} SEO configurations permanently deleted`, deletedCount: result.deletedCount };
  }

  const result = await SEO.updateMany(filter, { $set: { isDeleted: true } });
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.SEO_DELETED, { metadata: { count: result.modifiedCount } });
  emitSeoRealtime("deleted", { count: result.modifiedCount, permanent: false });
  return { message: `${result.modifiedCount} SEO configurations soft deleted`, modifiedCount: result.modifiedCount };
};

const SEO_CSV_COLUMNS: CsvColumn[] = [
  { header: "ID", value: (r) => r.id || r._id || "" },
  { header: "Name", value: (r) => r.name || "" },
  { header: "Page", value: (r) => r.page || "" },
  { header: "Path", value: (r) => r.path || "" },
  { header: "Page Type", value: (r) => r.type || "" },
  { header: "Meta Title", value: (r) => r.title || "" },
  { header: "Meta Description", value: (r) => r.description || "" },
  { header: "Keywords", value: (r) => r.keywords || "" },
  { header: "NoIndex", value: (r) => (r.noindex ? "Yes" : "No") },
  { header: "Vendor", value: (r) => csvUserLabel(r.vendorBy) },
  { header: "Created By", value: (r) => csvUserLabel(r.createdBy) },
  { header: "Active", value: (r) => (r.isActive ? "Yes" : "No") },
  { header: "Deleted", value: (r) => (r.isDeleted ? "Yes" : "No") },
  { header: "Created At", value: (r) => csvDateValue(r.createdAt) },
];

export const prepareSeoCsvExport = async (query: SeoListQuery = {}) => ({
  columns: SEO_CSV_COLUMNS,
  sortDirection: 1 as const,
  nextBatch: createModelBatchFetcher({
    model: SEO,
    baseFilter: await buildSeoFilter(query),
    populate: POPULATE,
    sortDirection: 1,
  }),
});

const SEO_CSV_ALIASES: Record<string, string> = {
  name: "name",
  identifier: "name",
  identifierkey: "name",
  page: "page",
  pagename: "page",
  displaypagename: "page",
  path: "path",
  url: "path",
  canonicalurl: "path",
  type: "type",
  pagetype: "type",
  title: "title",
  metatitle: "title",
  description: "description",
  metadescription: "description",
  desc: "description",
  keywords: "keywords",
  targetkeywords: "keywords",
  noindex: "noindex",
  robots: "noindex",
  image: "image",
  vendorby: "vendorBy",
  vendor: "vendorBy",
  isactive: "isActive",
  active: "isActive",
  status: "isActive",
};

export const bulkUploadSeoCsv = (rows: Record<string, unknown>[], createdBy?: string) =>
  runCsvBulkUpload(rows, async (raw) => {
    const mapped = mapCsvRow(raw, SEO_CSV_ALIASES);
    delete mapped.id;
    delete mapped.ID;
    if (mapped.path && typeof mapped.path === "string" && !mapped.path.startsWith("/") && !/^https?:\/\//i.test(mapped.path)) {
      mapped.path = `/${mapped.path.trim()}`;
    }
    if (!str(mapped.name)) {
      const base = str(mapped.page || mapped.path).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (base) mapped.name = base;
    }
    if (mapped.vendorBy) mapped.vendorBy = await resolveCsvVendor(mapped.vendorBy);

    const name = str(mapped.name).toLowerCase();
    const path = str(mapped.path);
    const vendorBy = mapped.vendorBy ?? null;
    if (name && path) {
      const existing = await SEO.findOne({ $or: [{ name }, { path }], vendorBy, isDeleted: false });
      if (existing) {
        return updateSeo(String(existing._id), mapped as SeoBody);
      }
    }
    return createSeo(mapped as SeoBody, createdBy);
  });
