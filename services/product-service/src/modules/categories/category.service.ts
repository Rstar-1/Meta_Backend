import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Product, ProductCategory } from "../../../../../shared/models";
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
import type { CategoryBody, CategoryListQuery } from "./category.types";

const CACHE_NS = "product-categories";
const emitCategoryRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "ProductCategory",
    action,
    broadcastAll: true,
    data,
  });
};
const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];
const categoryName = (data: CategoryBody) => str(data.categoryName || data.name);

const findCategory = async (identifier: string) => {
  const category = await ProductCategory.findOne(
    identifierFilter(identifier, (v) => [{ categoryName: exactCi(v) }])
  );
  if (!category) throw AppError.notFound("Category not found");
  return category;
};

const productCountsByCategory = async (): Promise<Map<string, number>> => {
  const counts = await Product.aggregate<{ _id: unknown; count: number }>([
    { $match: { isDeleted: false } },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((c) => [String(c._id), c.count]));
};

export const createCategory = async (data: CategoryBody, createdBy?: string) => {
  const name = categoryName(data);
  if (!name) throw AppError.badRequest("Category name is required");

  const vendorById = await resolveVendorField(data);
  const existing = await ProductCategory.findOne({
    categoryName: exactCi(name),
    vendorBy: vendorById ?? null,
  });
  if (existing) {
    if (!existing.isDeleted) throw AppError.conflict(`Category "${name}" already exists`);
    existing.isDeleted = false;
    existing.isActive = data.isActive !== undefined ? toBool(data.isActive) : true;
    if (data.description !== undefined) existing.description = str(data.description);
    if (data.image !== undefined) existing.image = data.image;
    if (data.iconName !== undefined) existing.iconName = str(data.iconName);
    if (vendorById !== undefined) existing.vendorBy = vendorById;
    await existing.save();
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.CATEGORY_CREATED, { entityId: existing.id });
    emitCategoryRealtime("updated", { id: existing.id });
    logger.info(`CATEGORY_RESTORED_AND_UPDATED: ${existing.categoryName} (${existing.id})`);
    return existing.populate(POPULATE);
  }

  const id = str(data.id);
  const [existingId, creatorId] = await Promise.all([
    id ? ProductCategory.exists({ id }) : Promise.resolve(null),
    resolveUserObjectId(createdBy),
  ]);
  if (existingId) {
    throw AppError.conflict(`Category with ID ${id} already exists`);
  }

  const slug = (str(data.slug) || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const category = await ProductCategory.create({
    ...(id ? { id } : {}),
    categoryName: name,
    slug,
    description: str(data.description),
    image: data.image ?? "",
    iconName: str(data.iconName),
    count: Math.max(0, toNumber(data.count)),
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
  });

  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.CATEGORY_CREATED, { entityId: category.id });
  emitCategoryRealtime("created", { id: category.id });
  logger.info(`CATEGORY_CREATED: ${category.categoryName} (${category.id})`);
  return category.populate(POPULATE);
};

const buildCategoryFilter = async (query: CategoryListQuery = {}): Promise<Filter> => {
  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(query.search, ["id", "categoryName", "description"]),
  };
  mergeScopeFilter(filter, await resolveVendorScopeFilter(query));
  return filter;
};

export const getCategories = async (query: CategoryListQuery = {}) =>
  cache.wrap(
    CACHE_NS,
    { ...query },
    async () => {
      const isLite = toBool(query.lite);
      const paging = readPagination(query, 10, false);
      const [filter, countMap] = await Promise.all([
        buildCategoryFilter(query),
        isLite ? Promise.resolve(new Map<string, number>()) : productCountsByCategory(),
      ]);

      const base = isLite
        ? ProductCategory.find(filter).select("id categoryName isActive isDeleted createdBy vendorBy createdAt").sort({ createdAt: -1 })
        : ProductCategory.find(filter).populate(POPULATE).sort({ createdAt: -1 });
      const [categories, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? ProductCategory.countDocuments(filter) : Promise.resolve(0),
      ]);

      const withCounts = isLite
        ? categories
        : categories.map((c) => ({ ...c, count: countMap.get(String(c._id)) ?? c.count ?? 0 }));
      return paging.isPaginated ? pagedResult("categories", withCounts, total, paging) : withCounts;
    },
    60
  );

export const getCategoryById = async (identifier: string) => {
  const category = await findCategory(identifier);
  await category.populate(POPULATE);
  const count = await Product.countDocuments({ categoryId: category._id, isDeleted: false });
  return { ...category.toObject(), count };
};

export const updateCategory = async (identifier: string, data: CategoryBody) => {
  const category = await findCategory(identifier);

  const name = categoryName(data);
  if (name) {
    if (await ProductCategory.exists({ categoryName: exactCi(name), _id: { $ne: category._id }, isDeleted: false })) {
      throw AppError.conflict(`Category "${name}" already exists`);
    }
    category.categoryName = name;
  }

  const newId = str(data.id);
  if (newId && newId !== category.id) {
    if (await ProductCategory.exists({ id: newId, _id: { $ne: category._id } })) {
      throw AppError.conflict(`Category with ID ${newId} already exists`);
    }
    category.id = newId;
  }

  if (data.description !== undefined) category.description = str(data.description);
  if (data.slug !== undefined) category.slug = str(data.slug);
  else if (name) category.slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (data.image !== undefined) category.image = data.image;
  if (data.iconName !== undefined) category.iconName = str(data.iconName);
  if (data.count !== undefined) category.count = Math.max(0, toNumber(data.count));
  const vendorById = await resolveVendorField(data);
  if (vendorById !== undefined) category.vendorBy = vendorById;
  if (data.isActive !== undefined) category.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) category.isDeleted = toBool(data.isDeleted);

  await category.save();
  cache.invalidate(CACHE_NS);
  cache.invalidate("products");
  eventBus.publish(DOMAIN_EVENTS.CATEGORY_UPDATED, { entityId: category.id });
  emitCategoryRealtime("updated", { id: category.id });
  logger.info(`CATEGORY_UPDATED: ${category.categoryName} (${category.id})`);
  return category.populate(POPULATE);
};

export const deleteCategory = async (identifier: string) => {
  const category = await findCategory(identifier);

  if (category.isDeleted) {
    await ProductCategory.deleteOne({ _id: category._id });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.CATEGORY_DELETED, { entityId: category.id });
    emitCategoryRealtime("deleted", { id: category.id, permanent: true });
    logger.info(`CATEGORY_PERMANENTLY_DELETED: ${category.categoryName} (${category.id})`);
    return { deleted: true, message: `Category ${category.categoryName} permanently removed` };
  }

  category.isDeleted = true;
  await category.save();
  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.CATEGORY_DELETED, { entityId: category.id });
  emitCategoryRealtime("deleted", { id: category.id, permanent: false });
  logger.info(`CATEGORY_DELETED: ${category.categoryName} (${category.id})`);
  return { deleted: true, message: `Category ${category.categoryName} deleted successfully` };
};

export const bulkDeleteCategories = async (body: unknown) => {
  const ids = readBulkIds(body, "categoryIds");
  const matched = await ProductCategory.find(bulkFilter(ids, ["categoryName"]));
  if (matched.length === 0) throw AppError.notFound("No matching categories found");

  if (isPermanent(body)) {
    await ProductCategory.deleteMany({ _id: { $in: matched.map((c) => c._id) } });
    cache.invalidate(CACHE_NS);
    eventBus.publish(DOMAIN_EVENTS.CATEGORY_DELETED, { metadata: { count: matched.length, permanent: true } });
    emitCategoryRealtime("deleted", { count: matched.length, permanent: true });
    return { deleted: true, totalCount: matched.length, message: `${matched.length} category(s) permanently deleted` };
  }

  const hardIds = matched.filter((c) => c.isDeleted).map((c) => c._id);
  const softIds = matched.filter((c) => !c.isDeleted).map((c) => c._id);
  await Promise.all([
    hardIds.length ? ProductCategory.deleteMany({ _id: { $in: hardIds } }) : Promise.resolve(),
    softIds.length ? ProductCategory.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } }) : Promise.resolve(),
  ]);

  cache.invalidate(CACHE_NS);
  eventBus.publish(DOMAIN_EVENTS.CATEGORY_DELETED, { metadata: { count: matched.length } });
  emitCategoryRealtime("deleted", { count: matched.length, permanent: false });
  return {
    deleted: true,
    totalCount: matched.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${matched.length} category(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};

const CATEGORY_CSV_COLUMNS: CsvColumn[] = [
  { header: "ID", value: (r) => r.id || r._id || "" },
  { header: "Category Name", value: (r) => r.categoryName || "" },
  { header: "Slug", value: (r) => r.slug || "" },
  { header: "Description", value: (r) => r.description || "" },
  { header: "Icon Name", value: (r) => r.iconName || "" },
  { header: "Products Count", value: (r) => r.count ?? 0 },
  { header: "Vendor", value: (r) => csvUserLabel(r.vendorBy) },
  { header: "Created By", value: (r) => csvUserLabel(r.createdBy) },
  { header: "Active", value: (r) => (r.isActive ? "Yes" : "No") },
  { header: "Deleted", value: (r) => (r.isDeleted ? "Yes" : "No") },
  { header: "Created At", value: (r) => csvDateValue(r.createdAt) },
];

export const prepareCategoriesCsvExport = async (query: CategoryListQuery = {}) => {
  const [baseFilter, countMap] = await Promise.all([
    buildCategoryFilter(query),
    productCountsByCategory(),
  ]);
  return {
    columns: CATEGORY_CSV_COLUMNS,
    nextBatch: createModelBatchFetcher({
      model: ProductCategory,
      baseFilter,
      populate: POPULATE,
      mapRows: (rows) =>
        rows.map((c) => ({ ...c, count: countMap.get(String(c._id)) ?? c.count ?? 0 })),
    }),
  };
};

const CATEGORY_CSV_ALIASES: Record<string, string> = {
  categoryname: "categoryName",
  category: "categoryName",
  name: "categoryName",
  title: "categoryName",
  slug: "slug",
  description: "description",
  desc: "description",
  iconname: "iconName",
  icon: "iconName",
  image: "image",
  vendorby: "vendorBy",
  vendor: "vendorBy",
  isactive: "isActive",
  active: "isActive",
  status: "isActive",
};

export const bulkUploadCategoriesCsv = (rows: Record<string, unknown>[], createdBy?: string) =>
  runCsvBulkUpload(rows, async (raw) => {
    const mapped = mapCsvRow(raw, CATEGORY_CSV_ALIASES);
    delete mapped.id;
    delete mapped.ID;
    if (mapped.vendorBy) mapped.vendorBy = await resolveCsvVendor(mapped.vendorBy);
    return createCategory(mapped as CategoryBody, createdBy);
  });
