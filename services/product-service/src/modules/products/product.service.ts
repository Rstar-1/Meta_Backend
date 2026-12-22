import mongoose from "mongoose";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import {
  Product,
  ProductCategory,
  type ReviewInput,
  type SpecificationInput,
} from "../../../../../shared/models";
import {
  AppError,
  appendAndFilter,
  baseListFilter,
  bulkFilter,
  cache,
  createModelBatchFetcher,
  CREATOR_POPULATE,
  csvCategoryLabel,
  csvDateValue,
  csvUserLabel,
  cursorResult,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  LIST_TIEBREAKER_SORT,
  logger,
  mapCsvRow,
  mergeScopeFilter,
  pagedResult,
  parseList,
  readBulkIds,
  readCursor,
  readPagination,
  resolveCsvVendor,
  resolveCursorFilter,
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
import type { ProductBody, ProductListQuery } from "./product.types";
import { validateProductSeverity } from "./product.validation";

const CACHE_NS = "products";

const emitProductRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "Product",
    action,
    broadcastAll: true,
    data,
  });
};

const LIST_POPULATE = [
  { path: "categoryId", select: "id categoryName count" },
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];

const POPULATE = [
  ...LIST_POPULATE,
  { path: "reviews.createdBy", select: CREATOR_POPULATE },
];

const findProduct = async (identifier: string) => {
  const product = await Product.findOne(
    identifierFilter(identifier, (v) => [{ productName: exactCi(v) }])
  );
  if (!product) throw AppError.notFound("Product not found");
  return product;
};

const resolveCategoryId = async (identifier: unknown, vendorById?: unknown) => {
  const value = str(identifier);
  if (!value) throw AppError.badRequest("Category ID is required");
  const baseFilter = {
    ...identifierFilter(value, (v) => [{ categoryName: exactCi(v) }]),
    isDeleted: false,
  };
  const category =
    (vendorById ? await ProductCategory.findOne({ ...baseFilter, vendorBy: vendorById }) : null) ||
    (await ProductCategory.findOne(baseFilter));
  if (!category) throw AppError.notFound("Category not found or inactive");
  return category._id;
};

const changeCategoryCount = (categoryId: unknown, by: 1 | -1) =>
  categoryId ? ProductCategory.updateOne({ _id: categoryId }, { $inc: { count: by } }).catch(() => {}) : Promise.resolve();

const toReview = (r: ReviewInput & { createdBy?: unknown }, fallbackCreator: unknown) => ({
  id: str(r.id) || `REV-${Date.now()}`,
  comment: str(r.comment),
  rating: Math.max(1, Math.min(5, toNumber(r.rating, 5))),
  isActive: r.isActive !== undefined ? toBool(r.isActive) : true,
  isDeleted: toBool(r.isDeleted),
  createdBy: r.createdBy ?? fallbackCreator,
});

export const createProduct = async (data: ProductBody, createdBy?: string) => {
  const productName = str(data.productName || data.name);
  if (!productName) throw AppError.badRequest("Product name is required");
  const cleanPrice = typeof data.price === "string" ? data.price.replace(/,/g, "").trim() : data.price;
  if (cleanPrice === undefined || cleanPrice === "" || !Number.isFinite(Number(cleanPrice))) {
    throw AppError.badRequest("Valid price is required");
  }

  const id = str(data.id);
  const [existingId, creatorId, vendorById] = await Promise.all([
    id ? Product.exists({ id }) : Promise.resolve(null),
    resolveUserObjectId(createdBy),
    resolveVendorField(data),
  ]);
  if (existingId) throw AppError.conflict(`Product with ID ${id} already exists`);
  const categoryId = await resolveCategoryId(data.categoryId, vendorById);

  const product = await Product.create({
    ...(id ? { id } : {}),
    productName,
    description: str(data.description),
    shortDesc: str(data.shortDesc),
    price: Number(cleanPrice),
    unit: str(data.unit) || "Pcs",
    currency: str(data.currency) || "INR",
    totalStock: Math.max(0, toNumber(data.totalStock)),
    reservedStock: Math.max(0, toNumber(data.reservedStock)),
    stockStatus: data.stockStatus !== undefined ? toBool(data.stockStatus) : true,
    isTrending: toBool(data.isTrending),
    severity: data.severity ? validateProductSeverity(data.severity) : "pending",
    categoryId,
    image: data.image ?? "",
    images: parseList(data.images),
    badges: parseList(data.badges),
    specifications: parseList<SpecificationInput>(data.specifications),
    reviews: parseList<ReviewInput>(data.reviews).map((r) => toReview(r, creatorId ?? null)),
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    createdBy: creatorId ?? null,
    vendorBy: vendorById ?? null,
  });

  void changeCategoryCount(categoryId, 1);
  await product.populate(LIST_POPULATE);
  cache.invalidate(CACHE_NS);
  cache.invalidate("product-categories");
  eventBus.publish(DOMAIN_EVENTS.PRODUCT_CREATED, { entityId: product.id });
  emitProductRealtime("created", { id: product.id, _id: String(product._id) });
  logger.info(`PRODUCT_CREATED: ${product.productName} (${product.id})`);
  return product;
};

const buildProductFilter = async (query: ProductListQuery = {}): Promise<Filter> => {
  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(query.search, ["id", "productName", "shortDesc", "description"]),
  };

  const [vendorScope, catDoc] = await Promise.all([
    resolveVendorScopeFilter(query),
    query.categoryId && !isObjectId(query.categoryId)
      ? ProductCategory.findOne({ id: query.categoryId }).select("_id").lean()
      : Promise.resolve(null),
  ]);
  mergeScopeFilter(filter, vendorScope);

  if (query.categoryId) {
    filter.categoryId = isObjectId(query.categoryId)
      ? new mongoose.Types.ObjectId(query.categoryId)
      : (catDoc?._id ?? new mongoose.Types.ObjectId());
  }
  if (query.severity) filter.severity = validateProductSeverity(query.severity);
  if (query.isTrending !== undefined) filter.isTrending = toBool(query.isTrending);
  if (query.stockStatus !== undefined) filter.stockStatus = toBool(query.stockStatus);
  return filter;
};

export const getProducts = async (query: ProductListQuery = {}) =>
  cache.wrap(
    CACHE_NS,
    { ...query },
    async () => {
      const filter = await buildProductFilter(query);
      const isLite = toBool(query.lite);
      const cursor = readCursor(query.lastId);
      const paging = readPagination(query, 10, cursor.enabled);

      if (cursor.enabled) {
        const cursorClause = await resolveCursorFilter(Product, cursor, -1);
        appendAndFilter(filter, cursorClause);
        const q = isLite
          ? Product.find(filter).select("id productName isActive isDeleted createdBy vendorBy createdAt")
          : Product.find(filter).populate(LIST_POPULATE);
        const rawProducts = await q.sort(LIST_TIEBREAKER_SORT).limit(paging.limit + 1).lean();
        return cursorResult("products", rawProducts, paging.limit);
      }

      const base = isLite
        ? Product.find(filter).select("id productName isActive isDeleted createdBy vendorBy createdAt").sort(LIST_TIEBREAKER_SORT)
        : Product.find(filter).populate(LIST_POPULATE).sort(LIST_TIEBREAKER_SORT);
      const [products, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? Product.countDocuments(filter) : Promise.resolve(0),
      ]);

      return paging.isPaginated ? pagedResult("products", products, total, paging) : products;
    },
    60
  );

export const getProductById = async (identifier: string) => (await findProduct(identifier)).populate(POPULATE);

export const updateProduct = async (identifier: string, data: ProductBody) => {
  const product = await findProduct(identifier);

  const nextName = str(data.productName || data.name);
  if (nextName) product.productName = nextName;
  if (data.description !== undefined) product.description = str(data.description);
  if (data.shortDesc !== undefined) product.shortDesc = str(data.shortDesc);
  if (data.price !== undefined) {
    if (!Number.isFinite(Number(data.price))) throw AppError.badRequest("Valid price is required");
    product.price = Number(data.price);
  }
  if (data.unit !== undefined) product.unit = str(data.unit);
  if (data.currency !== undefined) product.currency = str(data.currency);
  if (data.totalStock !== undefined) product.totalStock = Math.max(0, toNumber(data.totalStock));
  if (data.reservedStock !== undefined) product.reservedStock = Math.max(0, toNumber(data.reservedStock));
  if (data.stockStatus !== undefined) product.stockStatus = toBool(data.stockStatus);
  if (data.isTrending !== undefined) product.isTrending = toBool(data.isTrending);
  if (data.severity !== undefined) product.severity = validateProductSeverity(data.severity);
  if (data.image !== undefined) product.image = data.image;
  if (data.images !== undefined) product.set("images", parseList(data.images));
  if (data.badges !== undefined) product.set("badges", parseList(data.badges));
  if (data.specifications !== undefined) {
    product.set("specifications", parseList<SpecificationInput>(data.specifications));
  }
  if (data.reviews !== undefined) {
    product.set(
      "reviews",
      parseList<ReviewInput>(data.reviews).map((r) => toReview(r, product.createdBy))
    );
  }

  if (data.categoryId) {
    const newCategoryId = await resolveCategoryId(data.categoryId);
    if (!newCategoryId.equals(product.categoryId)) {
      if (!product.isDeleted) {
        await changeCategoryCount(product.categoryId, -1);
        await changeCategoryCount(newCategoryId, 1);
      }
      product.categoryId = newCategoryId;
    }
  }

  const vendorById = await resolveVendorField(data);
  if (vendorById !== undefined) product.vendorBy = vendorById;
  if (data.isActive !== undefined) product.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) {
    const willDelete = toBool(data.isDeleted);
    if (willDelete !== product.isDeleted) await changeCategoryCount(product.categoryId, willDelete ? -1 : 1);
    product.isDeleted = willDelete;
  }

  await product.save();
  cache.invalidate(CACHE_NS);
  cache.invalidate("product-categories");
  eventBus.publish(DOMAIN_EVENTS.PRODUCT_UPDATED, { entityId: product.id });
  emitProductRealtime("updated", { id: product.id, _id: String(product._id) });
  logger.info(`PRODUCT_UPDATED: ${product.productName} (${product.id})`);
  return product.populate(POPULATE);
};

export const deleteProduct = async (identifier: string) => {
  const product = await findProduct(identifier);

  if (product.isDeleted) {
    await Product.deleteOne({ _id: product._id });
    cache.invalidate(CACHE_NS);
    cache.invalidate("product-categories");
    eventBus.publish(DOMAIN_EVENTS.PRODUCT_DELETED, { entityId: product.id });
    emitProductRealtime("deleted", { id: product.id, permanent: true });
    logger.info(`PRODUCT_PERMANENTLY_DELETED: ${product.productName} (${product.id})`);
    return { deleted: true, message: `Product ${product.productName} permanently removed` };
  }

  product.isDeleted = true;
  await product.save();
  void changeCategoryCount(product.categoryId, -1);
  cache.invalidate(CACHE_NS);
  cache.invalidate("product-categories");
  eventBus.publish(DOMAIN_EVENTS.PRODUCT_DELETED, { entityId: product.id });
  emitProductRealtime("deleted", { id: product.id, permanent: false });
  logger.info(`PRODUCT_DELETED: ${product.productName} (${product.id})`);
  return { deleted: true, message: `Product ${product.productName} deleted successfully` };
};

export const bulkDeleteProducts = async (body: unknown) => {
  const ids = readBulkIds(body, "productIds");
  const matched = await Product.find(bulkFilter(ids, ["productName"]));
  if (matched.length === 0) throw AppError.notFound("No matching products found");

  const active = matched.filter((p) => !p.isDeleted);
  active.forEach((p) => { void changeCategoryCount(p.categoryId, -1); });

  if (isPermanent(body)) {
    await Product.deleteMany({ _id: { $in: matched.map((p) => p._id) } });
    cache.invalidate(CACHE_NS);
    cache.invalidate("product-categories");
    eventBus.publish(DOMAIN_EVENTS.PRODUCT_DELETED, { metadata: { count: matched.length, permanent: true } });
    emitProductRealtime("deleted", { count: matched.length, permanent: true });
    return { deleted: true, totalCount: matched.length, message: `${matched.length} product(s) permanently deleted` };
  }

  const hardIds = matched.filter((p) => p.isDeleted).map((p) => p._id);
  const softIds = active.map((p) => p._id);
  await Promise.all([
    hardIds.length ? Product.deleteMany({ _id: { $in: hardIds } }) : Promise.resolve(),
    softIds.length ? Product.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } }) : Promise.resolve(),
  ]);

  cache.invalidate(CACHE_NS);
  cache.invalidate("product-categories");
  eventBus.publish(DOMAIN_EVENTS.PRODUCT_DELETED, { metadata: { count: matched.length } });
  emitProductRealtime("deleted", { count: matched.length, permanent: false });
  return {
    deleted: true,
    totalCount: matched.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${matched.length} product(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};

export const addReview = async (identifier: string, review: ReviewInput, createdBy?: string) => {
  const product = await findProduct(identifier);
  const rating = Number(review.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw AppError.badRequest("Valid rating (1-5) is required");
  }

  const creatorId = await resolveUserObjectId(createdBy);
  product.reviews.push(toReview({ ...review, id: `REV-${Date.now()}`, isDeleted: false }, creatorId ?? null));
  await product.save();
  cache.invalidate(CACHE_NS);
  return product.populate(POPULATE);
};

export const deleteReview = async (identifier: string, reviewId: string) => {
  const product = await findProduct(identifier);
  const index = product.reviews.findIndex((r) => r.id === reviewId || String(r._id) === reviewId);
  if (index === -1) throw AppError.notFound("Review not found");

  product.reviews.splice(index, 1);
  await product.save();
  cache.invalidate(CACHE_NS);
  logger.info(`REVIEW_DELETED: ${reviewId} from product ${product.id}`);
  return product.populate(POPULATE);
};

const PRODUCT_CSV_COLUMNS: CsvColumn[] = [
  { header: "ID", value: (r) => r.id || r._id || "" },
  { header: "Product Name", value: (r) => r.productName || "" },
  { header: "Category", value: (r) => csvCategoryLabel(r.categoryId) },
  { header: "Price", value: (r) => r.price ?? "" },
  { header: "Currency", value: (r) => r.currency || "INR" },
  { header: "Stock", value: (r) => r.totalStock ?? 0 },
  { header: "Unit", value: (r) => r.unit || "" },
  { header: "In Stock", value: (r) => (r.stockStatus ? "Yes" : "No") },
  { header: "Trending", value: (r) => (r.isTrending ? "Yes" : "No") },
  { header: "Severity", value: (r) => r.severity || "" },
  { header: "Vendor", value: (r) => csvUserLabel(r.vendorBy) },
  { header: "Created By", value: (r) => csvUserLabel(r.createdBy) },
  { header: "Active", value: (r) => (r.isActive ? "Yes" : "No") },
  { header: "Deleted", value: (r) => (r.isDeleted ? "Yes" : "No") },
  { header: "Created At", value: (r) => csvDateValue(r.createdAt) },
];

export const prepareProductsCsvExport = async (query: ProductListQuery = {}) => ({
  columns: PRODUCT_CSV_COLUMNS,
  nextBatch: createModelBatchFetcher({
    model: Product,
    baseFilter: await buildProductFilter(query),
    populate: LIST_POPULATE,
  }),
});

const PRODUCT_CSV_ALIASES: Record<string, string> = {
  productname: "productName",
  name: "productName",
  title: "productName",
  product: "productName",
  categoryid: "categoryId",
  category: "categoryId",
  productcategory: "categoryId",
  price: "price",
  currency: "currency",
  totalstock: "totalStock",
  stock: "totalStock",
  unit: "unit",
  stockstatus: "stockStatus",
  instock: "stockStatus",
  istrending: "isTrending",
  trending: "isTrending",
  severity: "severity",
  description: "description",
  desc: "description",
  shortdesc: "shortDesc",
  shortdescription: "shortDesc",
  image: "image",
  badges: "badges",
  tags: "badges",
  vendorby: "vendorBy",
  vendor: "vendorBy",
  isactive: "isActive",
  active: "isActive",
  status: "isActive",
};

export const bulkUploadProductsCsv = (rows: Record<string, unknown>[], createdBy?: string) =>
  runCsvBulkUpload(rows, async (raw) => {
    const mapped = mapCsvRow(raw, PRODUCT_CSV_ALIASES);
    delete mapped.id;
    delete mapped.ID;
    if (typeof mapped.price === "string") mapped.price = mapped.price.replace(/,/g, "").trim();
    if (typeof mapped.totalStock === "string") mapped.totalStock = mapped.totalStock.replace(/,/g, "").trim();
    if (mapped.vendorBy) mapped.vendorBy = await resolveCsvVendor(mapped.vendorBy);
    return createProduct(mapped as ProductBody, createdBy);
  });
