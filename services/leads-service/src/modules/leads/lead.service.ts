import mongoose from "mongoose";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import {
  LEAD_CATEGORIES,
  LEAD_SEVERITIES,
  Lead,
  Role,
  User,
  type LeadCategory,
  type LeadSeverity,
} from "../../../../../shared/models";
import {
  AppError,
  appendAndFilter,
  baseListFilter,
  bulkFilter,
  cache,
  createModelBatchFetcher,
  CREATOR_POPULATE,
  csvDateValue,
  csvUserLabel,
  cursorResult,
  emitRealtimeEvent,
  identifierFilter,
  isObjectId,
  isPermanent,
  LIST_TIEBREAKER_SORT,
  logger,
  mapCsvRow,
  pagedResult,
  readBulkIds,
  readCursor,
  readPagination,
  resolveCsvVendor,
  resolveCursorFilter,
  resolveUserObjectId,
  runCsvBulkUpload,
  searchFilter,
  str,
  toBool,
  toNumber,
  type CsvColumn,
  type Filter,
} from "../../../../../shared/utils";
import type { LeadBody, LeadListQuery } from "./lead.types";

const emitLeadRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "Lead",
    action,
    broadcastAll: true,
    data,
  });
};

const isSeverity = (value: string): value is LeadSeverity => (LEAD_SEVERITIES as readonly string[]).includes(value);

const pick = (...values: Array<string | undefined>): string | undefined => values.find((v) => v !== undefined);

const fields = (data: LeadBody) => ({
  name: pick(data.name, data.leadFullName, data.fullName),
  mobile: pick(data.mobile, data.mobileNumber, data.phone, data.contactNumber),
  email: pick(data.email, data.emailAddress),
  location: pick(data.location, data.address, data.city),
  notes: pick(data.requirementDetails, data.notes, data.description, data.requirements),
  active: data.publishedStatus ?? data.isActive,
});

const findLead = async (identifier: string) => {
  const lead = await Lead.findOne(identifierFilter(identifier, (v) => [{ mobile: v }, { email: v.toLowerCase() }]));
  if (!lead) throw AppError.notFound("Lead not found");
  return lead;
};

export const getLeadAccessFilter = async (
  userIdOrIdentifier?: unknown
): Promise<Filter | null> => {
  if (!userIdOrIdentifier) return null;
  const userObjectId = await resolveUserObjectId(userIdOrIdentifier);
  if (!userObjectId) return null;

  const requestingUser = await User.findById(userObjectId).populate("roleId").lean();
  if (requestingUser) {
    const roleDoc = requestingUser.roleId as { rolename?: string; name?: string; permissions?: string[] } | null;
    const roleName = String(roleDoc?.rolename || roleDoc?.name || requestingUser.role || "")
      .toLowerCase()
      .trim();
    const permissions = roleDoc?.permissions || [];
    if (
      roleName === "admin" ||
      roleName === "dev_admin" ||
      roleName === "devadmin" ||
      roleName === "dev admin" ||
      roleName.includes("admin") ||
      (Array.isArray(permissions) && (permissions.includes("Full_Access") || permissions.includes("*")))
    ) {
      return null;
    }
  }

  const adminRoles = await Role.find({
    $or: [
      { rolename: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { name: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { permissions: { $in: ["Full_Access", "*"] } },
    ],
  })
    .select("_id")
    .lean();
  const adminRoleIds = adminRoles.map((r) => r._id);

  const adminUsers = await User.find({
    $or: [
      { role: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { roleId: { $in: adminRoleIds } },
    ],
  })
    .select("_id")
    .lean();

  const userObjId = new mongoose.Types.ObjectId(userObjectId);
  const adminObjectIds: mongoose.Types.ObjectId[] = adminUsers
    .map((u) => u._id)
    .filter((id) => mongoose.Types.ObjectId.isValid(String(id)))
    .map((id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id))));

  const userMobile = requestingUser?.mobile ? str(requestingUser.mobile) : "";
  const reqRoleDoc = requestingUser?.roleId as { rolename?: string; name?: string } | null;
  const roleName = String(reqRoleDoc?.rolename || reqRoleDoc?.name || requestingUser?.role || "")
    .toLowerCase()
    .trim();
  const isVendor = roleName === "vendor" || roleName.includes("vendor");

  if (isVendor) {
    return {
      $or: [
        { vendorBy: userObjId },
        { createdBy: userObjId },
        ...(userMobile ? [{ clientKey: userMobile }] : []),
      ],
    };
  }

  return {
    $or: [
      { vendorBy: userObjId },
      { createdBy: userObjId },
      ...(userMobile ? [{ clientKey: userMobile }] : []),
      {
        createdBy: { $in: [...adminObjectIds, null] },
        vendorBy: { $in: [null, undefined] },
        clientKey: { $in: [null, undefined, ""] },
      },
    ],
  };
};

export const createLead = async (data: LeadBody, createdBy?: string) => {
  const f = fields(data);
  const name = str(f.name);
  const mobile = str(f.mobile);
  const rawCat = str(data.category).toLowerCase();
  const category: LeadCategory = (LEAD_CATEGORIES as readonly string[]).includes(rawCat)
    ? (rawCat as LeadCategory)
    : "enquiry";

  if (!name) throw AppError.badRequest("Lead Full Name is required");
  if (!mobile) throw AppError.badRequest("Mobile Number is required");

  const raw = data as Record<string, unknown>;
  const resolvedCreatedBy =
    (await resolveUserObjectId(createdBy || raw.createdBy || raw.userId)) ||
    (createdBy && isObjectId(createdBy) ? createdBy : undefined);
  const creatorId = resolvedCreatedBy ? new mongoose.Types.ObjectId(resolvedCreatedBy) : null;

  const rawClientKey = str(data.clientKey || data.client_key || data.vendorMobile);
  const rawVendorBy = data.vendorBy || data.VendorBy;
  let resolvedVendorBy = rawVendorBy ? await resolveUserObjectId(rawVendorBy) : null;

  if (!resolvedVendorBy && rawClientKey) {
    const vendorUser = await User.findOne({
      $or: [{ mobile: rawClientKey }, { id: rawClientKey }, { email: rawClientKey.toLowerCase() }],
      isDeleted: false,
    }).lean();
    if (vendorUser) {
      resolvedVendorBy = String(vendorUser._id);
    }
  }
  const vendorById = resolvedVendorBy ? new mongoose.Types.ObjectId(resolvedVendorBy) : null;

  const creatorScope = creatorId ? { createdBy: creatorId } : {};
  const vendorScope = vendorById ? { vendorBy: vendorById } : rawClientKey ? { clientKey: rawClientKey } : {};
  if (mobile && (await Lead.exists({ mobile, isDeleted: false, ...creatorScope, ...vendorScope }))) {
    throw AppError.conflict(`Lead with mobile ${mobile} already exists`);
  }

  const severity = str(data.severity).toLowerCase();
  const notes = str(f.notes);
  const quantity = toNumber(data.quantity, 1);

  const lead = new Lead({
    ...(str(data.id) ? { id: str(data.id) } : {}),
    category,
    clientKey: rawClientKey || null,
    quantity,
    name,
    mobile,
    email: str(f.email).toLowerCase(),
    location: str(f.location),
    description: notes,
    notes,
    severity: isSeverity(severity) ? severity : "low",
    isActive: f.active !== undefined ? toBool(f.active) : true,
    createdBy: creatorId,
    vendorBy: vendorById,
  });
  await lead.save();

  if (lead.createdBy) await lead.populate("createdBy", CREATOR_POPULATE);
  if (lead.vendorBy) await lead.populate("vendorBy", CREATOR_POPULATE);
  cache.invalidate("leads");
  logger.info(`LEAD_CREATED: ${lead.name} (${lead.id})`);
  eventBus.publish(DOMAIN_EVENTS.LEAD_CREATED, { entityId: lead.id, metadata: { category: lead.category } });
  emitLeadRealtime("created", { id: lead.id, _id: String(lead._id), category: lead.category });
  return lead;
};

const buildLeadFilter = async (query: LeadListQuery = {}): Promise<{
  filter: Filter;
  vendorFilterScope: Filter | null;
  creatorScope: Filter | null;
}> => {
  const filter: Filter = {
    ...baseListFilter({ isDeleted: query.isDeleted, isActive: query.publishedStatus ?? query.isActive }),
    ...searchFilter(query.search, ["id", "name", "mobile", "email", "location", "description", "notes"]),
  };
  if (query.severity) filter.severity = str(query.severity).toLowerCase();
  if (query.category) {
    const catStr = str(query.category).toLowerCase().trim();
    const normalizedCat = catStr === "leads" || catStr === "manual" ? "manual" : catStr;
    filter.category = normalizedCat;
  }

  const filterVendorMobile = str(query.clientKey || query.vendorMobile || query.vendorBy || query.vendorId);
  let vendorFilterScope: Filter | null = null;
  if (filterVendorMobile && filterVendorMobile.toLowerCase() !== "all") {
    const userOr: Filter[] = [{ mobile: filterVendorMobile }, { id: filterVendorMobile }];
    if (isObjectId(filterVendorMobile)) userOr.push({ _id: new mongoose.Types.ObjectId(filterVendorMobile) });
    const vUser = await User.findOne({ $or: userOr, isDeleted: false }).select("_id").lean();
    const vId = vUser
      ? new mongoose.Types.ObjectId(vUser._id)
      : isObjectId(filterVendorMobile)
        ? new mongoose.Types.ObjectId(filterVendorMobile)
        : null;
    vendorFilterScope = vId
      ? { $or: [{ clientKey: filterVendorMobile }, { vendorBy: vId }, { vendorBy: null, createdBy: vId }] }
      : { clientKey: filterVendorMobile };
    appendAndFilter(filter, vendorFilterScope);
  }

  const creatorScope = await getLeadAccessFilter(query.userId || query.createdBy);
  appendAndFilter(filter, creatorScope);
  return { filter, vendorFilterScope, creatorScope };
};

export const getLeads = async (query: LeadListQuery = {}) => {
  return cache.wrap(
    "leads",
    query as Record<string, unknown>,
    async () => {
      const { filter, vendorFilterScope, creatorScope } = await buildLeadFilter(query);
      const cursor = readCursor(query.lastId);
      const isLite = toBool(query.lite);
      const paging = readPagination(query, 10, true);

      if (cursor.enabled) {
        const cursorClause = await resolveCursorFilter(Lead, cursor, -1);
        appendAndFilter(filter, cursorClause);
        const q = isLite
          ? Lead.find(filter).populate("createdBy", CREATOR_POPULATE)
          : Lead.find(filter).populate("createdBy", CREATOR_POPULATE).populate("vendorBy", CREATOR_POPULATE);
        const rawLeads = await q.sort(LIST_TIEBREAKER_SORT).limit(paging.limit + 1).lean();
        return cursorResult("leads", rawLeads, paging.limit);
      }

      const base = isLite
        ? Lead.find(filter).populate("createdBy", CREATOR_POPULATE).sort(LIST_TIEBREAKER_SORT)
        : Lead.find(filter)
            .populate("createdBy", CREATOR_POPULATE)
            .populate("vendorBy", CREATOR_POPULATE)
            .sort(LIST_TIEBREAKER_SORT);

      const countMatch: Filter = {
        ...(filter.category ? { category: filter.category } : {}),
        ...(creatorScope ? creatorScope : {}),
        ...(vendorFilterScope ? vendorFilterScope : {}),
      };

      const [leads, total, groupedCounts] = await Promise.all([
        base.skip(paging.skip).limit(paging.limit).lean(),
        Lead.countDocuments(filter),
        isLite
          ? Promise.resolve([])
          : Lead.aggregate<{ _id: { isDeleted?: boolean; isActive?: boolean; severity?: string }; count: number }>([
              ...(Object.keys(countMatch).length ? [{ $match: countMatch }] : []),
              {
                $group: {
                  _id: { isDeleted: "$isDeleted", isActive: "$isActive", severity: "$severity" },
                  count: { $sum: 1 },
                },
              },
            ]),
      ]);

      let active = 0;
      let inactive = 0;
      let trash = 0;
      let high = 0;
      let medium = 0;
      let low = 0;
      for (const row of groupedCounts) {
        if (row._id?.isDeleted) {
          trash += row.count;
        } else {
          if (row._id?.isActive) active += row.count;
          else inactive += row.count;
          if (row._id?.severity === "high") high += row.count;
          else if (row._id?.severity === "medium") medium += row.count;
          else if (row._id?.severity === "low") low += row.count;
        }
      }

      const result = pagedResult("leads", leads, total, paging) as Record<string, unknown>;
      result.counts = {
        all: active + inactive,
        active,
        inactive,
        trash,
        high,
        medium,
        low,
      };
      return result;
    },
    30
  );
};

export const getLeadById = async (identifier: string) =>
  (await findLead(identifier)).populate([
    { path: "createdBy", select: CREATOR_POPULATE },
    { path: "vendorBy", select: CREATOR_POPULATE },
  ]);

export const updateLead = async (identifier: string, data: LeadBody) => {
  const lead = await findLead(identifier);
  const f = fields(data);

  if (data.category !== undefined) {
    const rawCat = str(data.category).toLowerCase();
    if ((LEAD_CATEGORIES as readonly string[]).includes(rawCat)) {
      lead.set("category", rawCat);
    }
  }
  if (data.quantity !== undefined) {
    lead.set("quantity", toNumber(data.quantity, 1));
  }

  const rawVendorBy = data.vendorBy !== undefined ? data.vendorBy : data.VendorBy;
  if (rawVendorBy !== undefined) {
    const resolvedVendorBy = rawVendorBy ? await resolveUserObjectId(rawVendorBy) : null;
    lead.set("vendorBy", resolvedVendorBy ? new mongoose.Types.ObjectId(resolvedVendorBy) : null);
  }

  if (f.name !== undefined) lead.name = str(f.name);
  if (f.mobile !== undefined) lead.mobile = str(f.mobile);
  if (f.email !== undefined) lead.email = str(f.email).toLowerCase();
  if (f.location !== undefined) lead.location = str(f.location);
  if (f.notes !== undefined) {
    lead.description = str(f.notes);
    lead.notes = str(f.notes);
  }
  if (data.severity !== undefined) {
    const severity = str(data.severity).toLowerCase();
    if (isSeverity(severity)) lead.severity = severity;
  }
  if (f.active !== undefined) lead.isActive = toBool(f.active);
  if (data.isDeleted !== undefined) lead.isDeleted = toBool(data.isDeleted);

  await lead.save();
  cache.invalidate("leads");
  if (lead.createdBy) await lead.populate("createdBy", CREATOR_POPULATE);
  if (lead.vendorBy) await lead.populate("vendorBy", CREATOR_POPULATE);
  logger.info(`LEAD_UPDATED: ${lead.name} (${lead.id})`);
  eventBus.publish(DOMAIN_EVENTS.LEAD_UPDATED, { entityId: lead.id });
  emitLeadRealtime("updated", { id: lead.id, _id: String(lead._id), category: lead.category });
  return lead;
};

export const updateLeadSeverity = (identifier: string, severity: unknown) => {
  const normalized = str(severity).toLowerCase();
  if (!isSeverity(normalized)) {
    throw AppError.badRequest(`Severity must be one of: ${LEAD_SEVERITIES.join(", ")}`);
  }
  return updateLead(identifier, { severity: normalized });
};

export const deleteLead = async (identifier: string, permanent: boolean) => {
  const lead = await findLead(identifier);

  cache.invalidate("leads");
  if (permanent) {
    await Lead.deleteOne({ _id: lead._id });
    logger.info(`LEAD_PERMANENTLY_DELETED: ${lead.name} (${lead.id})`);
    eventBus.publish(DOMAIN_EVENTS.LEAD_DELETED, { entityId: lead.id, metadata: { permanent: true } });
    emitLeadRealtime("deleted", { id: lead.id, permanent: true });
    return { message: "Lead permanently deleted", id: lead.id };
  }

  lead.isDeleted = true;
  await lead.save();
  logger.info(`LEAD_SOFT_DELETED: ${lead.name} (${lead.id})`);
  eventBus.publish(DOMAIN_EVENTS.LEAD_DELETED, { entityId: lead.id, metadata: { permanent: false } });
  emitLeadRealtime("deleted", { id: lead.id, permanent: false });
  return { message: "Lead soft deleted", id: lead.id };
};

export const bulkDeleteLeads = async (body: unknown) => {
  const filter = bulkFilter(readBulkIds(body, "leadIds"));
  cache.invalidate("leads");

  if (isPermanent(body)) {
    const result = await Lead.deleteMany(filter);
    emitLeadRealtime("deleted", { count: result.deletedCount, permanent: true });
    return { message: `${result.deletedCount} leads permanently deleted`, deletedCount: result.deletedCount };
  }

  const result = await Lead.updateMany(filter, { $set: { isDeleted: true } });
  emitLeadRealtime("deleted", { count: result.modifiedCount, permanent: false });
  return { message: `${result.modifiedCount} leads soft deleted`, modifiedCount: result.modifiedCount };
};

const formatLeadProducts = (products: unknown): string => {
  if (!Array.isArray(products)) return "";
  return products
    .map((p) => {
      if (!p || typeof p !== "object") return String(p || "");
      const item = p as Record<string, unknown>;
      const title = item.productName || item.name || item.product || item.productId || "";
      const qty = item.quantity ?? "";
      return qty !== "" ? `${title} (x${qty})` : String(title);
    })
    .filter(Boolean)
    .join("; ");
};

const LEAD_CSV_COLUMNS: CsvColumn[] = [
  { header: "ID", value: (r) => r.id || r._id || "" },
  { header: "Category", value: (r) => r.category || "" },
  { header: "Name", value: (r) => r.name || "" },
  { header: "Mobile", value: (r) => r.mobile || "" },
  { header: "Email", value: (r) => r.email || "" },
  { header: "Location", value: (r) => r.location || "" },
  { header: "Products", value: (r) => formatLeadProducts(r.products) },
  { header: "Quantity", value: (r) => r.quantity ?? "" },
  { header: "Severity", value: (r) => r.severity || "" },
  { header: "Description", value: (r) => r.description || r.notes || "" },
  { header: "Vendor", value: (r) => csvUserLabel(r.vendorBy) },
  { header: "Created By", value: (r) => csvUserLabel(r.createdBy) },
  { header: "Active", value: (r) => (r.isActive ? "Yes" : "No") },
  { header: "Deleted", value: (r) => (r.isDeleted ? "Yes" : "No") },
  { header: "Created At", value: (r) => csvDateValue(r.createdAt) },
];

export const prepareLeadsCsvExport = async (query: LeadListQuery = {}) => {
  const { filter } = await buildLeadFilter(query);
  return {
    columns: LEAD_CSV_COLUMNS,
    nextBatch: createModelBatchFetcher({
      model: Lead,
      baseFilter: filter,
      populate: [
        { path: "createdBy", select: CREATOR_POPULATE },
        { path: "vendorBy", select: CREATOR_POPULATE },
      ],
    }),
  };
};

const LEAD_CSV_ALIASES: Record<string, string> = {
  category: "category",
  leadcategory: "category",
  name: "name",
  leadname: "name",
  fullname: "name",
  leadfullname: "name",
  mobile: "mobile",
  phone: "mobile",
  mobilenumber: "mobile",
  email: "email",
  emailaddress: "email",
  location: "location",
  address: "location",
  city: "location",
  severity: "severity",
  description: "description",
  notes: "description",
  requirementdetails: "description",
  desc: "description",
  quantity: "quantity",
  vendorby: "vendorBy",
  vendor: "vendorBy",
  isactive: "isActive",
  active: "isActive",
  status: "isActive",
};

export const bulkUploadLeadsCsv = (rows: Record<string, unknown>[], createdBy?: string) =>
  runCsvBulkUpload(rows, async (raw) => {
    const mapped = mapCsvRow(raw, LEAD_CSV_ALIASES);
    delete mapped.id;
    delete mapped.ID;
    if (typeof mapped.quantity === "string") mapped.quantity = mapped.quantity.replace(/,/g, "").trim();
    if (typeof mapped.mobile === "string" && /^\d+(?:\.\d+)?e\+\d+$/i.test(mapped.mobile.trim())) {
      mapped.mobile = String(Math.round(Number(mapped.mobile.trim())));
    }
    if (mapped.vendorBy) mapped.vendorBy = await resolveCsvVendor(mapped.vendorBy);
    return createLead(mapped as LeadBody, createdBy);
  });
