import mongoose from "mongoose";
import { CmsPage, type CmsArrayPairDto, type CmsFieldDto } from "../../../../../shared/models";
import {
  AppError,
  CREATOR_POPULATE,
  baseListFilter,
  bulkFilter,
  cache,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isPermanent,
  logger,
  mergeScopeFilter,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveUserObjectId,
  resolveVendorField,
  resolveVendorScopeFilter,
  searchFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";

const CACHE_NS = "cms";
const POPULATE = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "vendorBy", select: CREATOR_POPULATE },
];

const emitCmsRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "CmsPage",
    action,
    broadcastAll: true,
    data,
  });
};

const toSnakeKey = (name: string, idx = 0): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || `field_${idx + 1}`;

const normalizeSlug = (raw: unknown): string => {
  const s = str(raw).trim();
  if (!s || s === "/") return "/";
  return `/${s.replace(/^\/+|\/+$/g, "")}`;
};

const deriveSlugFromName = (pageName: string): string => {
  const clean = pageName.trim().toLowerCase();
  if (!clean || clean === "home") return "/";
  return `/${clean.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "page"}`;
};

const normalizePair = (raw: unknown): CmsArrayPairDto => {
  const itObj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (itObj.text !== undefined || itObj.img !== undefined || itObj.video !== undefined) {
    return {
      text: String(itObj.text ?? ""),
      img: String(itObj.img ?? ""),
      ...(itObj.video ? { video: String(itObj.video) } : {}),
    };
  }
  const legacyType = str(itObj.type).toLowerCase();
  const legacyVal = String(itObj.value ?? "");
  if (legacyType === "video") return { text: "", img: "", video: legacyVal };
  return legacyType === "image" ? { text: "", img: legacyVal } : { text: legacyVal, img: "" };
};

const sanitizeFields = (raw: unknown): CmsFieldDto[] => {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const usedKeys = new Set<string>();
  return list
    .map((entry, idx): CmsFieldDto | null => {
      if (!entry || typeof entry !== "object") return null;
      const obj = entry as Record<string, unknown>;
      const typeRaw = str(obj.type).toLowerCase();
      const type =
        typeRaw === "image"
          ? "image"
          : typeRaw === "video"
            ? "video"
            : typeRaw === "array"
              ? "array"
              : "text";
      const name = str(obj.name || obj.label || `Field ${idx + 1}`);
      let key = toSnakeKey(str(obj.key) || name, idx);
      while (usedKeys.has(key)) key = `${key}_${idx + 1}`;
      usedKeys.add(key);

      const items =
        type === "array" && Array.isArray(obj.items)
          ? obj.items
              .filter((it) => it && typeof it === "object")
              .map((it) => {
                if (Array.isArray(it)) {
                  const pairs = it.map(normalizePair);
                  return {
                    text: pairs[0]?.text || "",
                    img: pairs[0]?.img || "",
                    ...(pairs[0]?.video ? { video: pairs[0].video } : {}),
                    fields: pairs,
                  };
                }
                const itObj = it as Record<string, unknown>;
                if (Array.isArray(itObj.fields) && itObj.fields.length > 0) {
                  const pairs = itObj.fields.map(normalizePair);
                  return {
                    text: pairs[0]?.text || "",
                    img: pairs[0]?.img || "",
                    ...(pairs[0]?.video ? { video: pairs[0].video } : {}),
                    fields: pairs,
                  };
                }
                const pair = normalizePair(itObj);
                return { text: pair.text, img: pair.img, ...(pair.video ? { video: pair.video } : {}) };
              })
          : [];

      return {
        id: str(obj.id) || `fld-${Date.now()}-${idx}`,
        name,
        key,
        type,
        value: type === "array" ? "" : String(obj.value ?? ""),
        items,
      };
    })
    .filter((f): f is CmsFieldDto => Boolean(f));
};

export const buildCmsApiResponse = (fields: CmsFieldDto[] = []): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === "array") {
      const normalized = (field.items || []).map((item) =>
        Array.isArray(item.fields) && item.fields.length > 0
          ? item.fields.map((p) => ({
              text: p.text || "",
              img: p.img || "",
              ...(p.video ? { video: p.video } : {}),
            }))
          : [{ text: item.text || "", img: item.img || "", ...(item.video ? { video: item.video } : {}) }]
      );
      const isGrouped = normalized.some((grp) => grp.length > 1);
      out[field.key] = isGrouped ? normalized : normalized.map((grp) => grp[0]);
    } else if (field.type === "image") {
      out[field.key] = field.value || "[image]";
    } else if (field.type === "video") {
      out[field.key] = field.value || "[video]";
    } else {
      out[field.key] = field.value || "";
    }
  }
  return out;
};

const summarizePage = (doc: Record<string, any>) => {
  const fields = Array.isArray(doc.fields) ? (doc.fields as CmsFieldDto[]) : [];
  let textCount = 0;
  let imageCount = 0;
  let videoCount = 0;
  let arrayCount = 0;
  for (const f of fields) {
    if (f.type === "text") textCount += 1;
    else if (f.type === "image") imageCount += 1;
    else if (f.type === "video") videoCount += 1;
    else if (f.type === "array") arrayCount += 1;
  }
  const createdby = doc.createdby ?? doc.createdBy ?? null;
  const rawVendorBy = doc.vendorBy ?? doc.VendorBy ?? null;
  const creatorRef =
    createdby && typeof createdby === "object"
      ? String((createdby as Record<string, unknown>)._id || (createdby as Record<string, unknown>).id || "")
      : String(createdby || "");
  const vendorRef =
    rawVendorBy && typeof rawVendorBy === "object"
      ? String((rawVendorBy as Record<string, unknown>)._id || (rawVendorBy as Record<string, unknown>).id || "")
      : String(rawVendorBy || "");
  const vendorBy = creatorRef && vendorRef && creatorRef === vendorRef ? null : rawVendorBy;
  return {
    ...doc,
    createdby,
    createdBy: createdby,
    vendorBy,
    textCount,
    imageCount,
    videoCount,
    arrayCount,
    apiResponse: buildCmsApiResponse(fields),
  };
};

const findCmsPage = async (identifier: string) => {
  const page = await CmsPage.findOne(
    identifierFilter(identifier, (v) => [{ pageName: exactCi(v) }, { slug: normalizeSlug(v) }])
  );
  if (!page) throw AppError.notFound("CMS page not found");
  return page;
};

export const getCmsPages = async (query: Record<string, unknown> = {}) =>
  cache.wrap(
    CACHE_NS,
    { ...query },
    async () => {
      const filter: Filter = {
        ...baseListFilter(query),
        ...searchFilter(str(query.search), ["id", "pageName", "slug"]),
      };
      mergeScopeFilter(filter, await resolveVendorScopeFilter(query));

      const paging = readPagination(query, 20, false);
      const base = CmsPage.find(filter).populate(POPULATE).sort({ updatedAt: -1, createdAt: -1 });
      const [rawPages, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? CmsPage.countDocuments(filter) : Promise.resolve(0),
      ]);
      const pages = rawPages.map((p) => summarizePage(p as Record<string, unknown>));
      return paging.isPaginated ? pagedResult("pages", pages, total, paging) : pages;
    },
    60
  );

export const getCmsPageById = async (identifier: string) => {
  const page = await (await findCmsPage(identifier)).populate(POPULATE);
  return summarizePage(page.toJSON() as Record<string, unknown>);
};

export const getCmsContentBySlug = async (rawSlug: string, vendorQuery: Record<string, unknown> = {}) => {
  const slug = normalizeSlug(rawSlug || "/");
  const filter: Filter = { slug, isDeleted: false };
  mergeScopeFilter(filter, await resolveVendorScopeFilter(vendorQuery));
  const page = await CmsPage.findOne(filter).populate(POPULATE).lean();
  if (!page) throw AppError.notFound(`CMS page for slug "${slug}" not found`);
  return summarizePage(page as Record<string, unknown>);
};

const isVendorRole = (role?: string): boolean => String(role || "").toLowerCase().includes("vendor");

export const createCmsPage = async (
  data: Record<string, unknown>,
  createdBy?: string,
  actorRole?: string
) => {
  const pageName = str(data.pageName ?? data.name);
  if (!pageName) throw AppError.badRequest("Page name is required");
  const slug = str(data.slug) ? normalizeSlug(data.slug) : deriveSlugFromName(pageName);
  const vendorActor = isVendorRole(actorRole);
  const nextIsActive = vendorActor ? false : data.isActive !== undefined ? toBool(data.isActive) : true;

  const [vendorById, creatorId] = await Promise.all([
    resolveVendorField(data),
    resolveUserObjectId(createdBy),
  ]);
  const effectiveVendorById =
    vendorActor || (vendorById && creatorId && String(vendorById) === String(creatorId))
      ? null
      : vendorById ?? null;

  const existing = await CmsPage.findOne({
    pageName: exactCi(pageName),
    vendorBy: effectiveVendorById,
    ...(effectiveVendorById ? {} : { createdBy: creatorId ?? null }),
  });
  if (existing) {
    if (!existing.isDeleted) throw AppError.conflict(`CMS page "${pageName}" already exists`);
    existing.pageName = pageName;
    existing.slug = slug;
    existing.isActive = nextIsActive;
    existing.isDeleted = false;
    if (data.fields !== undefined) existing.set("fields", sanitizeFields(data.fields));
    existing.vendorBy = effectiveVendorById;
    await existing.save();
    cache.invalidate(CACHE_NS);
    emitCmsRealtime("updated", { id: existing.id, _id: String(existing._id) });
    const populated = await existing.populate(POPULATE);
    return summarizePage(populated.toJSON() as Record<string, unknown>);
  }

  const created = await CmsPage.create({
    pageName,
    slug,
    fields: sanitizeFields(data.fields),
    isActive: nextIsActive,
    isDeleted: false,
    createdBy: creatorId ?? null,
    vendorBy: effectiveVendorById,
  });

  cache.invalidate(CACHE_NS);
  emitCmsRealtime("created", { id: created.id, _id: String(created._id) });
  logger.info(`CMS_PAGE_CREATED: ${created.pageName} (${created.id})`);
  const populated = await created.populate(POPULATE);
  return summarizePage(populated.toJSON() as Record<string, unknown>);
};

export const updateCmsPage = async (
  identifier: string,
  data: Record<string, unknown>,
  updatedBy?: string,
  actorRole?: string
) => {
  const [page, vendorById, creatorId] = await Promise.all([
    findCmsPage(identifier),
    resolveVendorField(data),
    resolveUserObjectId(updatedBy),
  ]);

  if (!page.createdBy && creatorId) {
    page.createdBy = new mongoose.Types.ObjectId(creatorId);
  }

  const nextName = str(data.pageName ?? data.name);
  if (nextName) {
    page.pageName = nextName;
    if (data.slug === undefined) page.slug = deriveSlugFromName(nextName);
  }
  if (data.slug !== undefined) {
    page.slug = normalizeSlug(data.slug);
  }
  if (data.fields !== undefined) page.set("fields", sanitizeFields(data.fields));
  if (!isVendorRole(actorRole)) {
    if (vendorById !== undefined) {
      const ownerRef = String(page.createdBy || creatorId || "");
      page.vendorBy = vendorById && ownerRef && String(vendorById) === ownerRef ? null : vendorById;
    }
    if (data.isActive !== undefined) page.isActive = toBool(data.isActive);
  }
  if (data.isDeleted !== undefined) page.isDeleted = toBool(data.isDeleted);

  await page.save();
  cache.invalidate(CACHE_NS);
  emitCmsRealtime("updated", { id: page.id, _id: String(page._id) });
  const populated = await page.populate(POPULATE);
  return summarizePage(populated.toJSON() as Record<string, unknown>);
};

export const deleteCmsPage = async (identifier: string, permanent = false) => {
  const page = await findCmsPage(identifier);
  cache.invalidate(CACHE_NS);
  if (permanent || page.isDeleted) {
    await CmsPage.deleteOne({ _id: page._id });
    emitCmsRealtime("deleted", { id: page.id, permanent: true });
    return { id: page.id, deleted: true, permanent: true };
  }
  page.isDeleted = true;
  await page.save();
  emitCmsRealtime("deleted", { id: page.id, permanent: false });
  return summarizePage(page.toJSON() as Record<string, unknown>);
};

export const bulkDeleteCmsPages = async (body: unknown) => {
  const ids = readBulkIds(body, "ids");
  if (!ids.length) throw AppError.badRequest("No CMS page IDs provided");
  const filter = bulkFilter(ids);
  cache.invalidate(CACHE_NS);
  if (isPermanent(body)) {
    const res = await CmsPage.deleteMany(filter);
    emitCmsRealtime("deleted", { count: res.deletedCount, permanent: true });
    return { deletedCount: res.deletedCount, permanent: true };
  }
  const res = await CmsPage.updateMany(filter, { isDeleted: true });
  emitCmsRealtime("deleted", { count: res.modifiedCount, permanent: false });
  return { deletedCount: res.modifiedCount, permanent: false };
};
