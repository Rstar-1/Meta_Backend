import mongoose from "mongoose";
import { Blog, Product, type ReviewInput } from "../../../../../shared/models";
import {
  AppError,
  cache,
  CREATOR_POPULATE,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  logger,
  mergeScopeFilter,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveUserObjectId,
  resolveVendorScopeFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";
import type { NormalizedReview, ReviewBody, ReviewListQuery, ReviewTargetType } from "./review.types";

const REVIEW_POPULATE = [
  { path: "vendorBy", select: CREATOR_POPULATE },
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "reviews.createdBy", select: CREATOR_POPULATE },
];

type EmbeddedReview = ReviewInput & {
  _id?: mongoose.Types.ObjectId | string;
  createdBy?: unknown;
  createdAt?: Date;
  updatedAt?: Date;
};

type ParentDoc = {
  _id: mongoose.Types.ObjectId;
  id: string;
  productName?: string;
  blogName?: string;
  image?: string;
  images?: string[];
  vendorBy?: unknown;
  createdBy?: unknown;
  reviews: EmbeddedReview[];
  save: () => Promise<unknown>;
  populate: (paths: typeof REVIEW_POPULATE) => Promise<ParentDoc>;
};

const normalizeType = (value: unknown): ReviewTargetType | undefined => {
  const clean = str(value).toLowerCase();
  if (clean === "product" || clean === "products") return "product";
  if (clean === "blog" || clean === "blogs") return "blog";
  return undefined;
};

const toNormalizedReview = (
  parent: Pick<ParentDoc, "_id" | "id" | "productName" | "blogName" | "image" | "images" | "vendorBy">,
  type: ReviewTargetType,
  rev: EmbeddedReview
): NormalizedReview => {
  const isProduct = type === "product";
  const itemName = (isProduct ? parent.productName : parent.blogName) || parent.id || "-";
  const rating = Number(rev.rating) || 0;
  const id = str(rev.id) || String(rev._id || "");
  return {
    _id: String(rev._id || id),
    id,
    type,
    ...(isProduct ? { productId: parent.id, productName: itemName } : { blogId: parent.id, blogName: itemName }),
    targetId: String(parent._id),
    targetCode: parent.id,
    itemName,
    subText: `${isProduct ? "Product" : "Blog"} • ${parent.id}`,
    image: str(parent.image) || (Array.isArray(parent.images) ? str(parent.images[0]) : ""),
    comment: str(rev.comment),
    rating,
    ratingDisplay: rating ? `${rating}/5` : "-",
    isActive: rev.isActive !== undefined ? Boolean(rev.isActive) : true,
    isDeleted: Boolean(rev.isDeleted),
    createdBy: rev.createdBy ?? null,
    createdby: rev.createdBy ?? null,
    vendorBy: parent.vendorBy ?? null,
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt,
  };
};

const invalidateReviewCaches = () => {
  cache.invalidate("products");
  cache.invalidate("blogs");
  cache.invalidate("reviews");
};

const buildTargetFilter = async (
  query: ReviewListQuery,
  targetIdKey: "productId" | "blogId",
  nameField: "productName" | "blogName"
): Promise<Filter> => {
  const filter: Filter = { isDeleted: false, "reviews.0": { $exists: true } };
  const targetId = str(query[targetIdKey]);
  if (targetId) {
    Object.assign(filter, identifierFilter(targetId, (v) => [{ [nameField]: exactCi(v) }]));
  }
  const vendorScope = await resolveVendorScopeFilter(query);
  mergeScopeFilter(filter, vendorScope);
  return filter;
};

const collectReviews = async (query: ReviewListQuery = {}): Promise<NormalizedReview[]> => {
  const requestedType = normalizeType(query.type) ?? (query.productId ? "product" : query.blogId ? "blog" : undefined);
  const includeProducts = !requestedType || requestedType === "product";
  const includeBlogs = !requestedType || requestedType === "blog";

  const [products, blogs] = await Promise.all([
    includeProducts
      ? buildTargetFilter(query, "productId", "productName").then((f) =>
          Product.find(f).populate(REVIEW_POPULATE).lean()
        )
      : Promise.resolve([]),
    includeBlogs
      ? buildTargetFilter(query, "blogId", "blogName").then((f) =>
          Blog.find(f).populate(REVIEW_POPULATE).lean()
        )
      : Promise.resolve([]),
  ]);

  const deletedRaw = str(query.isDeleted).toLowerCase();
  const wantDeleted = deletedRaw === "true" ? true : deletedRaw === "all" ? null : false;
  const hasActiveFilter = query.isActive !== undefined && str(query.isActive) !== "" && str(query.isActive).toLowerCase() !== "all";
  const wantActive = hasActiveFilter ? toBool(query.isActive) : null;
  const search = str(query.search).toLowerCase();

  const list: NormalizedReview[] = [];
  const pushFromParents = (docs: unknown[], type: ReviewTargetType) => {
    for (const rawDoc of docs) {
      const parent = rawDoc as ParentDoc;
      if (!Array.isArray(parent.reviews)) continue;
      for (const rev of parent.reviews) {
        if (wantDeleted !== null && Boolean(rev.isDeleted) !== wantDeleted) continue;
        const revActive = rev.isActive !== undefined ? Boolean(rev.isActive) : true;
        if (wantActive !== null && revActive !== wantActive) continue;
        const normalized = toNormalizedReview(parent, type, rev);
        if (search) {
          const creator = rev.createdBy as { fullname?: string; name?: string; email?: string } | null;
          const haystack = [
            normalized.id,
            normalized.comment,
            normalized.itemName,
            normalized.targetCode,
            creator?.fullname,
            creator?.name,
            creator?.email,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(search)) continue;
        }
        list.push(normalized);
      }
    }
  };

  pushFromParents(products, "product");
  pushFromParents(blogs, "blog");

  list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return list;
};

const matchesReviewId = (rev: EmbeddedReview, identifier: string): boolean => {
  const clean = str(identifier);
  if (!clean) return false;
  return str(rev.id).toLowerCase() === clean.toLowerCase() || (rev._id ? String(rev._id) === clean : false);
};

const findReviewLocation = async (identifier: string) => {
  const clean = str(identifier);
  if (!clean) throw AppError.notFound("Review not found");
  const subQuery = isObjectId(clean)
    ? { $or: [{ "reviews._id": new mongoose.Types.ObjectId(clean) }, { "reviews.id": clean }] }
    : { "reviews.id": exactCi(clean) };

  const product = (await Product.findOne(subQuery)) as unknown as ParentDoc | null;
  if (product) {
    const index = product.reviews.findIndex((r) => matchesReviewId(r, clean));
    if (index !== -1) return { parent: product, index, type: "product" as const };
  }

  const blog = (await Blog.findOne(subQuery)) as unknown as ParentDoc | null;
  if (blog) {
    const index = blog.reviews.findIndex((r) => matchesReviewId(r, clean));
    if (index !== -1) return { parent: blog, index, type: "blog" as const };
  }

  throw AppError.notFound("Review not found");
};

export const getReviews = async (query: ReviewListQuery = {}) => {
  const items = await collectReviews(query);
  const paging = readPagination(query, 10, false);
  if (!paging.isPaginated) return items;
  const slice = items.slice(paging.skip, paging.skip + paging.limit);
  return pagedResult("reviews", slice, items.length, paging);
};

export const getReviewById = async (identifier: string): Promise<NormalizedReview> => {
  const { parent, index, type } = await findReviewLocation(identifier);
  await parent.populate(REVIEW_POPULATE);
  const review = parent.reviews[index];
  if (!review) throw AppError.notFound("Review not found");
  return toNormalizedReview(parent, type, review);
};

export const createReview = async (body: ReviewBody, fallbackCreatedBy?: string): Promise<NormalizedReview> => {
  const rating = Number(body.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw AppError.badRequest("Valid rating (1-5) is required");
  }

  const productId = str(body.productId);
  const blogId = str(body.blogId);
  const targetType: ReviewTargetType =
    blogId && !productId ? "blog" : normalizeType(body.type) === "blog" && blogId ? "blog" : "product";

  const targetIdentifier = targetType === "blog" ? blogId : productId;
  if (!targetIdentifier) {
    throw AppError.badRequest(targetType === "blog" ? "Blog ID is required" : "Product ID is required");
  }

  const parent = (
    targetType === "blog"
      ? await Blog.findOne(identifierFilter(targetIdentifier, (v) => [{ blogName: exactCi(v) }]))
      : await Product.findOne(identifierFilter(targetIdentifier, (v) => [{ productName: exactCi(v) }]))
  ) as unknown as ParentDoc | null;

  if (!parent) {
    throw AppError.notFound(targetType === "blog" ? "Blog not found" : "Product not found");
  }

  const creatorId = await resolveUserObjectId(body.createdBy ?? fallbackCreatedBy);
  const prefix = targetType === "blog" ? "BREW" : "REV";
  const newId = str(body.id) || `${prefix}-${Date.now()}`;
  const creatorObjectId = creatorId ? new mongoose.Types.ObjectId(creatorId) : null;

  parent.reviews.push({
    id: newId,
    comment: str(body.comment),
    rating,
    isActive: body.isActive !== undefined ? toBool(body.isActive) : true,
    isDeleted: false,
    createdBy: creatorObjectId,
  });

  await parent.save();
  await parent.populate(REVIEW_POPULATE);
  invalidateReviewCaches();

  const created = parent.reviews[parent.reviews.length - 1];
  if (!created) throw AppError.internal("Failed to persist created review");
  logger.info(`REVIEW_CREATED: ${created.id} on ${parent.id}`);
  return toNormalizedReview(parent, targetType, created);
};

export const updateReview = async (identifier: string, body: ReviewBody): Promise<NormalizedReview> => {
  const { parent, index, type } = await findReviewLocation(identifier);
  const review = parent.reviews[index];
  if (!review) throw AppError.notFound("Review not found");

  if (body.rating !== undefined) {
    const rating = Number(body.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw AppError.badRequest("Valid rating (1-5) is required");
    }
    review.rating = rating;
  }
  if (body.comment !== undefined) review.comment = str(body.comment);
  if (body.isActive !== undefined) review.isActive = toBool(body.isActive);
  if (body.isDeleted !== undefined) review.isDeleted = toBool(body.isDeleted);

  await parent.save();
  await parent.populate(REVIEW_POPULATE);
  invalidateReviewCaches();
  logger.info(`REVIEW_UPDATED: ${review.id || identifier}`);
  const updated = parent.reviews[index];
  if (!updated) throw AppError.notFound("Review not found");
  return toNormalizedReview(parent, type, updated);
};

export const deleteReview = async (identifier: string, permanent = false) => {
  const { parent, index } = await findReviewLocation(identifier);
  const review = parent.reviews[index];
  if (!review) throw AppError.notFound("Review not found");

  if (permanent || review.isDeleted) {
    parent.reviews.splice(index, 1);
    await parent.save();
    invalidateReviewCaches();
    logger.info(`REVIEW_PERMANENTLY_DELETED: ${review.id || identifier}`);
    return { deleted: true, permanent: true, message: "Review permanently deleted" };
  }

  review.isDeleted = true;
  await parent.save();
  invalidateReviewCaches();
  logger.info(`REVIEW_SOFT_DELETED: ${review.id || identifier}`);
  return { deleted: true, permanent: false, message: "Review moved to trash" };
};

export const bulkDeleteReviews = async (body: unknown) => {
  const ids = readBulkIds(body, "reviewIds");
  const permanent = isPermanent(body);
  const cleanIds = ids.map((id) => str(id)).filter(Boolean);
  const objectIds = cleanIds.filter(isObjectId).map((id) => new mongoose.Types.ObjectId(id));

  const queryFilter: Filter = {
    $or: [
      { "reviews.id": { $in: cleanIds } },
      ...(objectIds.length ? [{ "reviews._id": { $in: objectIds } }] : []),
    ],
  };

  const [products, blogs] = await Promise.all([
    Product.find(queryFilter),
    Blog.find(queryFilter),
  ]);

  const parents = [...products, ...blogs] as unknown as ParentDoc[];
  let softDeletedCount = 0;
  let permanentlyDeletedCount = 0;

  for (const parent of parents) {
    let changed = false;
    for (let i = parent.reviews.length - 1; i >= 0; i -= 1) {
      const rev = parent.reviews[i];
      if (!rev) continue;
      const matched = cleanIds.some((id) => matchesReviewId(rev, id));
      if (!matched) continue;
      changed = true;
      if (permanent || rev.isDeleted) {
        parent.reviews.splice(i, 1);
        permanentlyDeletedCount += 1;
      } else {
        rev.isDeleted = true;
        softDeletedCount += 1;
      }
    }
    if (changed) await parent.save();
  }

  const totalCount = softDeletedCount + permanentlyDeletedCount;
  if (totalCount === 0) throw AppError.notFound("No matching reviews found");

  invalidateReviewCaches();
  return {
    deleted: true,
    totalCount,
    softDeletedCount,
    permanentlyDeletedCount,
    message: `${totalCount} review(s) processed (${softDeletedCount} moved to trash, ${permanentlyDeletedCount} permanently deleted)`,
  };
};
