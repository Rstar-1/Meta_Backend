import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Blog, BlogCategory } from "../../../../../shared/models";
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
  toNumber,
  type CsvColumn,
  type Filter,
} from "../../../../../shared/utils";
import type { BlogCategoryBody, BlogCategoryListQuery } from "./blogCategory.types";

const CACHE_NS = "blog-categories";
const emitBlogCategoryRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "BlogCategory",
    action,
    broadcastAll: true,
    data,
  });
};
const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];
const categoryName = (data: BlogCategoryBody) => str(data.categoryName || data.name);

const findCategory = async (identifier: string) => {
  const category = await BlogCategory.findOne(
    identifierFilter(identifier, (v) => [{ categoryName: exactCi(v) }])
  );
  if (!category) throw AppError.notFound("Category not found");
  return category;
};

const blogCountsByCategory = async (): Promise<Map<string, number>> => {
  const counts = await Blog.aggregate<{ _id: unknown; count: number }>([
    { $match: { isDeleted: false } },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((c) => [String(c._id), c.count]));
};

export const createBlogCategory = async (data: BlogCategoryBody, createdBy?: string) => {
  const name = categoryName(data);
  if (!name) throw AppError.badRequest("Category name is required");

  const vendorById = await resolveVendorField(data);
  const existing = await BlogCategory.findOne({
    categoryName: exactCi(name),
    vendorBy: vendorById ?? null,
  });
  if (existing) {
    if (!existing.isDeleted) throw AppError.conflict(`Category "${name}" already exists`);
    existing.isDeleted = false;
    existing.isActive = data.isActive !== undefined ? toBool(data.isActive) : true;
    if (data.count !== undefined) existing.count = Math.max(0, toNumber(data.count));
    if (vendorById !== undefined) existing.vendorBy = vendorById;
    await existing.save();
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_CREATED, { entityId: existing.id });
    emitBlogCategoryRealtime("updated", { id: existing.id });
    logger.info(`BLOG_CATEGORY_RESTORED_AND_UPDATED: ${existing.categoryName} (${existing.id})`);
    return existing.populate(POPULATE);
  }

  const id = str(data.id);
  const [existingId, creatorId] = await Promise.all([
    id ? BlogCategory.exists({ id }) : Promise.resolve(null),
    resolveUserObjectId(createdBy),
  ]);
  if (existingId) {
    throw AppError.conflict(`Category with ID ${id} already exists`);
  }

  const category = await BlogCategory.create({
    ...(id ? { id } : {}),
    categoryName: name,
    count: Math.max(0, toNumber(data.count)),
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
  });

  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_CREATED, { entityId: category.id });
  emitBlogCategoryRealtime("created", { id: category.id });
  logger.info(`BLOG_CATEGORY_CREATED: ${category.categoryName} (${category.id})`);
  return category.populate(POPULATE);
};

const buildBlogCategoryFilter = async (query: BlogCategoryListQuery = {}): Promise<Filter> => {
  const filter: Filter = { ...baseListFilter(query), ...searchFilter(query.search, ["id", "categoryName"]) };
  mergeScopeFilter(filter, await resolveVendorScopeFilter(query));
  return filter;
};

export const getBlogCategories = async (query: BlogCategoryListQuery = {}) =>
  cache.wrap(
    CACHE_NS,
    { ...query },
    async () => {
      const isLite = toBool(query.lite);
      const paging = readPagination(query, 10, false);
      const [filter, countMap] = await Promise.all([
        buildBlogCategoryFilter(query),
        isLite ? Promise.resolve(new Map<string, number>()) : blogCountsByCategory(),
      ]);

      const base = isLite
        ? BlogCategory.find(filter).select("id categoryName isActive isDeleted createdBy vendorBy createdAt").sort({ createdAt: -1 })
        : BlogCategory.find(filter).populate(POPULATE).sort({ createdAt: -1 });
      const [categories, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? BlogCategory.countDocuments(filter) : Promise.resolve(0),
      ]);

      const withCounts = isLite
        ? categories
        : categories.map((c) => ({ ...c, count: countMap.get(String(c._id)) ?? c.count ?? 0 }));
      return paging.isPaginated ? pagedResult("categories", withCounts, total, paging) : withCounts;
    },
    60
  );

export const getBlogCategoryById = async (identifier: string) => {
  const category = await findCategory(identifier);
  await category.populate(POPULATE);
  const count = await Blog.countDocuments({ categoryId: category._id, isDeleted: false });
  return { ...category.toObject(), count };
};

export const updateBlogCategory = async (identifier: string, data: BlogCategoryBody) => {
  const category = await findCategory(identifier);

  const name = categoryName(data);
  if (name) {
    if (await BlogCategory.exists({ categoryName: exactCi(name), _id: { $ne: category._id }, isDeleted: false })) {
      throw AppError.conflict(`Category "${name}" already exists`);
    }
    category.categoryName = name;
  }

  const newId = str(data.id);
  if (newId && newId !== category.id) {
    if (await BlogCategory.exists({ id: newId, _id: { $ne: category._id } })) {
      throw AppError.conflict(`Category with ID ${newId} already exists`);
    }
    category.id = newId;
  }

  const vendorById = await resolveVendorField(data);
  if (vendorById !== undefined) category.vendorBy = vendorById;
  if (data.count !== undefined) category.count = Math.max(0, toNumber(data.count));
  if (data.isActive !== undefined) category.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) category.isDeleted = toBool(data.isDeleted);

  await category.save();
  cache.invalidate(CACHE_NS);
  cache.invalidate("blogs");
  eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_UPDATED, { entityId: category.id });
  emitBlogCategoryRealtime("updated", { id: category.id });
  logger.info(`BLOG_CATEGORY_UPDATED: ${category.categoryName} (${category.id})`);
  return category.populate(POPULATE);
};

export const deleteBlogCategory = async (identifier: string) => {
  const category = await findCategory(identifier);

  if (category.isDeleted) {
    await BlogCategory.deleteOne({ _id: category._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_DELETED, { entityId: category.id });
    emitBlogCategoryRealtime("deleted", { id: category.id, permanent: true });
    logger.info(`BLOG_CATEGORY_PERMANENTLY_DELETED: ${category.categoryName} (${category.id})`);
    return { deleted: true, message: `Category ${category.categoryName} permanently removed` };
  }

  category.isDeleted = true;
  await category.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_DELETED, { entityId: category.id });
  emitBlogCategoryRealtime("deleted", { id: category.id, permanent: false });
  logger.info(`BLOG_CATEGORY_DELETED: ${category.categoryName} (${category.id})`);
  return { deleted: true, message: `Category ${category.categoryName} deleted successfully` };
};

export const bulkDeleteBlogCategories = async (body: unknown) => {
  const ids = readBulkIds(body, "categoryIds");
  const matched = await BlogCategory.find(bulkFilter(ids, ["categoryName"]));
  if (matched.length === 0) throw AppError.notFound("No matching categories found");

  if (isPermanent(body)) {
    await BlogCategory.deleteMany({ _id: { $in: matched.map((c) => c._id) } });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_DELETED, { metadata: { count: matched.length, permanent: true } });
    emitBlogCategoryRealtime("deleted", { count: matched.length, permanent: true });
    return { deleted: true, totalCount: matched.length, message: `${matched.length} category(s) permanently deleted` };
  }

  const hardIds = matched.filter((c) => c.isDeleted).map((c) => c._id);
  const softIds = matched.filter((c) => !c.isDeleted).map((c) => c._id);
  await Promise.all([
    hardIds.length ? BlogCategory.deleteMany({ _id: { $in: hardIds } }) : Promise.resolve(),
    softIds.length ? BlogCategory.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } }) : Promise.resolve(),
  ]);

  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.BLOG_CATEGORY_DELETED, { metadata: { count: matched.length } });
  emitBlogCategoryRealtime("deleted", { count: matched.length, permanent: false });
  return {
    deleted: true,
    totalCount: matched.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${matched.length} category(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};

const BLOG_CATEGORY_CSV_COLUMNS: CsvColumn[] = [
  { header: "ID", value: (r) => r.id || r._id || "" },
  { header: "Category Name", value: (r) => r.categoryName || "" },
  { header: "Blogs Count", value: (r) => r.count ?? 0 },
  { header: "Vendor", value: (r) => csvUserLabel(r.vendorBy) },
  { header: "Created By", value: (r) => csvUserLabel(r.createdBy) },
  { header: "Active", value: (r) => (r.isActive ? "Yes" : "No") },
  { header: "Deleted", value: (r) => (r.isDeleted ? "Yes" : "No") },
  { header: "Created At", value: (r) => csvDateValue(r.createdAt) },
];

export const prepareBlogCategoriesCsvExport = async (query: BlogCategoryListQuery = {}) => {
  const [baseFilter, countMap] = await Promise.all([
    buildBlogCategoryFilter(query),
    blogCountsByCategory(),
  ]);
  return {
    columns: BLOG_CATEGORY_CSV_COLUMNS,
    nextBatch: createModelBatchFetcher({
      model: BlogCategory,
      baseFilter,
      populate: POPULATE,
      mapRows: (rows) =>
        rows.map((c) => ({ ...c, count: countMap.get(String(c._id)) ?? c.count ?? 0 })),
    }),
  };
};

const BLOG_CATEGORY_CSV_ALIASES: Record<string, string> = {
  categoryname: "categoryName",
  category: "categoryName",
  name: "categoryName",
  title: "categoryName",
  vendorby: "vendorBy",
  vendor: "vendorBy",
  isactive: "isActive",
  active: "isActive",
  status: "isActive",
};

export const bulkUploadBlogCategoriesCsv = (rows: Record<string, unknown>[], createdBy?: string) =>
  runCsvBulkUpload(rows, async (raw) => {
    const mapped = mapCsvRow(raw, BLOG_CATEGORY_CSV_ALIASES);
    delete mapped.id;
    delete mapped.ID;
    if (mapped.vendorBy) mapped.vendorBy = await resolveCsvVendor(mapped.vendorBy);
    return createBlogCategory(mapped as BlogCategoryBody, createdBy);
  });
