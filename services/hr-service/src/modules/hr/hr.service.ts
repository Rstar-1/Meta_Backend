import type { Model, PopulateOptions } from "mongoose";
import { Company, Employee } from "../../../../../shared/models";
import {
  AppError,
  CREATOR_POPULATE,
  baseListFilter,
  bulkFilter,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveHrField,
  resolveUserObjectId,
  searchFilter,
  str,
  toBool,
  toNumber,
} from "../../../../../shared/utils";

const BASE_POPULATE: PopulateOptions[] = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "hrBy", select: CREATOR_POPULATE },
];

const resolveCompanyId = async (val: unknown) => {
  const s = str(typeof val === "object" && val !== null ? (val as { _id?: unknown; id?: unknown })._id ?? (val as { id?: unknown }).id : val);
  if (!s) return null;
  if (isObjectId(s)) return s;
  const cmp = await Company.findOne({ id: s, isDeleted: false }).select("_id").lean();
  return cmp?._id ?? null;
};

interface HrEntityConfig {
  model: Model<any>;
  listKey: string;
  label: string;
  nameField: string;
  searchFields: readonly string[];
  populate: PopulateOptions[];
  prepareBody: (data: Record<string, unknown>, isCreate: boolean) => Promise<Record<string, unknown>>;
}

export const HR_ENTITIES: Record<"companies" | "employees", HrEntityConfig> = {
  companies: {
    model: Company,
    listKey: "companies",
    label: "Company",
    nameField: "companyName",
    searchFields: ["id", "companyName", "email", "phone", "website"],
    populate: BASE_POPULATE,
    prepareBody: async (data, isCreate) => {
      const name = str(data.companyName ?? data.name);
      if (isCreate && !name) throw AppError.badRequest("Company name is required");
      return {
        ...(name ? { companyName: name } : {}),
        ...(data.email !== undefined ? { email: str(data.email).toLowerCase() } : {}),
        ...(data.phone !== undefined ? { phone: str(data.phone) } : {}),
        ...(data.website !== undefined ? { website: str(data.website) } : {}),
        ...(data.image !== undefined ? { image: str(data.image) } : {}),
        ...(data.description !== undefined ? { description: str(data.description) } : {}),
      };
    },
  },
  employees: {
    model: Employee,
    listKey: "employees",
    label: "Employee",
    nameField: "employeeName",
    searchFields: ["id", "employeeName", "email", "mobile", "department", "designation"],
    populate: [...BASE_POPULATE, { path: "companyId", select: "id companyName" }],
    prepareBody: async (data, isCreate) => {
      const name = str(data.employeeName ?? data.fullname ?? data.name);
      if (isCreate && !name) throw AppError.badRequest("Employee name is required");
      const hasCompany = data.companyId !== undefined;
      const companyId = hasCompany ? await resolveCompanyId(data.companyId) : undefined;
      return {
        ...(name ? { employeeName: name } : {}),
        ...(data.email !== undefined ? { email: str(data.email).toLowerCase() } : {}),
        ...(data.mobile !== undefined ? { mobile: str(data.mobile) } : {}),
        ...(hasCompany ? { companyId } : {}),
        ...(data.department !== undefined ? { department: str(data.department) } : {}),
        ...(data.designation !== undefined ? { designation: str(data.designation) } : {}),
        ...(data.salary !== undefined ? { salary: Math.max(0, toNumber(data.salary)) } : {}),
        ...(data.joiningDate !== undefined ? { joiningDate: data.joiningDate ? new Date(String(data.joiningDate)) : null } : {}),
        ...(data.joiningTime !== undefined ? { joiningTime: str(data.joiningTime) } : {}),
        ...(data.image !== undefined ? { image: str(data.image) } : {}),
      };
    },
  },
};

export const listHrEntities = async (key: "companies" | "employees", query: Record<string, unknown> = {}) => {
  const cfg = HR_ENTITIES[key];
  const filter = {
    ...baseListFilter(query),
    ...searchFilter(str(query.search), cfg.searchFields),
  };
  const paging = readPagination(query, 10, false);
  const base = cfg.model.find(filter).populate(cfg.populate).sort({ createdAt: -1 });
  const [rows, total] = await Promise.all([
    (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
    paging.isPaginated ? cfg.model.countDocuments(filter) : Promise.resolve(0),
  ]);
  return paging.isPaginated ? pagedResult(cfg.listKey, rows, total, paging) : rows;
};

export const getHrEntityById = async (key: "companies" | "employees", identifier: string) => {
  const cfg = HR_ENTITIES[key];
  const doc = await cfg.model
    .findOne(identifierFilter(identifier, (v) => [{ [cfg.nameField]: exactCi(v) }]))
    .populate(cfg.populate);
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);
  return doc;
};

export const createHrEntity = async (
  key: "companies" | "employees",
  data: Record<string, unknown>,
  authUserId?: string
) => {
  const cfg = HR_ENTITIES[key];
  const prepared = await cfg.prepareBody(data, true);
  const creatorId = await resolveUserObjectId(data.createdBy ?? authUserId);
  const hrById = await resolveHrField(data);

  const created = await cfg.model.create({
    ...prepared,
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isDeleted: data.isDeleted !== undefined ? toBool(data.isDeleted) : false,
    createdBy: creatorId ?? null,
    hrBy: hrById ?? null,
  });

  return created.populate(cfg.populate);
};

export const updateHrEntity = async (
  key: "companies" | "employees",
  identifier: string,
  data: Record<string, unknown>
) => {
  const cfg = HR_ENTITIES[key];
  const doc = await cfg.model.findOne(identifierFilter(identifier, (v) => [{ [cfg.nameField]: exactCi(v) }]));
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);

  const prepared = await cfg.prepareBody(data, false);
  Object.assign(doc, prepared);
  if (data.isActive !== undefined) doc.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) doc.isDeleted = toBool(data.isDeleted);
  const hrById = await resolveHrField(data);
  if (hrById !== undefined) doc.hrBy = hrById;

  await doc.save();
  return doc.populate(cfg.populate);
};

export const deleteHrEntity = async (key: "companies" | "employees", identifier: string, permanent = false) => {
  const cfg = HR_ENTITIES[key];
  const doc = await cfg.model.findOne(identifierFilter(identifier));
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);
  if (permanent || doc.isDeleted) {
    await cfg.model.deleteOne({ _id: doc._id });
    return { id: doc.id, deleted: true, permanent: true };
  }
  doc.isDeleted = true;
  await doc.save();
  return doc;
};

export const bulkDeleteHrEntities = async (key: "companies" | "employees", body: unknown) => {
  const cfg = HR_ENTITIES[key];
  const ids = readBulkIds(body, "ids");
  if (!ids.length) throw AppError.badRequest(`No ${cfg.label.toLowerCase()} IDs provided`);
  const filter = bulkFilter(ids);
  if (isPermanent(body)) {
    const res = await cfg.model.deleteMany(filter);
    return { deletedCount: res.deletedCount, permanent: true };
  }
  const res = await cfg.model.updateMany(filter, { isDeleted: true });
  return { deletedCount: res.modifiedCount, permanent: false };
};
