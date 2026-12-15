import type { Model, PopulateOptions } from "mongoose";
import { Company, Employee, RECRUITMENT_STAGES } from "../../../../../shared/models";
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
  type Filter,
} from "../../../../../shared/utils";

const BASE_POPULATE: PopulateOptions[] = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "hrBy", select: CREATOR_POPULATE },
];
const COMPANY_SELECT = "id companyName industry address email phone signatoryName signatoryTitle";

const resolveCompanyId = async (val: unknown) => {
  const s = str(typeof val === "object" && val !== null ? (val as { _id?: unknown; id?: unknown })._id ?? (val as { id?: unknown }).id : val);
  if (!s || s.toLowerCase() === "all") return null;
  if (isObjectId(s)) return s;
  const cmp = await Company.findOne({ id: s, isDeleted: false }).select("_id").lean();
  return cmp?._id ?? null;
};

const normalizeStage = (val: unknown) => {
  const clean = str(val).toLowerCase();
  return RECRUITMENT_STAGES.find((s) => s.toLowerCase() === clean);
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
    searchFields: ["id", "companyName", "industry", "email", "phone", "address", "signatoryName", "website"],
    populate: BASE_POPULATE,
    prepareBody: async (data, isCreate) => {
      const name = str(data.companyName ?? data.name);
      if (isCreate && !name) throw AppError.badRequest("Company name is required");
      const signatory = data.signatoryName ?? data.authorisedSignatory;
      return {
        ...(name ? { companyName: name } : {}),
        ...(data.industry !== undefined ? { industry: str(data.industry) } : {}),
        ...(data.email !== undefined ? { email: str(data.email).toLowerCase() } : {}),
        ...(data.phone !== undefined ? { phone: str(data.phone) } : {}),
        ...(data.address !== undefined ? { address: str(data.address) } : {}),
        ...(signatory !== undefined ? { signatoryName: str(signatory) } : {}),
        ...(data.signatoryTitle !== undefined ? { signatoryTitle: str(data.signatoryTitle) } : {}),
        ...(data.website !== undefined ? { website: str(data.website) } : {}),
        ...(data.image !== undefined ? { image: str(data.image) } : {}),
        ...(data.description !== undefined ? { description: str(data.description) } : {}),
      };
    },
  },
  employees: {
    model: Employee,
    listKey: "employees",
    label: "Candidate",
    nameField: "employeeName",
    searchFields: ["id", "employeeName", "email", "mobile", "department", "designation", "stage"],
    populate: [...BASE_POPULATE, { path: "companyId", select: COMPANY_SELECT }],
    prepareBody: async (data, isCreate) => {
      const name = str(data.employeeName ?? data.fullName ?? data.fullname ?? data.name);
      if (isCreate && !name) throw AppError.badRequest("Candidate full name is required");
      const hasCompany = data.companyId !== undefined;
      const companyId = hasCompany ? await resolveCompanyId(data.companyId) : undefined;
      const rawPhone = data.mobile ?? data.phone;
      const rawPos = data.designation ?? data.position;
      const rawSal = data.salary ?? data.expectedSalary;
      const stage = data.stage !== undefined ? normalizeStage(data.stage) : undefined;
      if (data.stage !== undefined && !stage) throw AppError.badRequest("Invalid recruitment stage");

      return {
        ...(name ? { employeeName: name } : {}),
        ...(data.email !== undefined ? { email: str(data.email).toLowerCase() } : {}),
        ...(rawPhone !== undefined ? { mobile: str(rawPhone) } : {}),
        ...(hasCompany ? { companyId } : {}),
        ...(data.department !== undefined ? { department: str(data.department) } : {}),
        ...(rawPos !== undefined ? { designation: str(rawPos) } : {}),
        ...(rawSal !== undefined ? { salary: Math.max(0, toNumber(rawSal)) } : {}),
        ...(stage ? { stage, ...(stage === "Offer Sent" ? { offerSentAt: new Date() } : {}), ...(stage === "Hired" ? { hiredAt: new Date() } : {}) } : {}),
        ...(data.offerNote !== undefined ? { offerNote: str(data.offerNote) } : {}),
        ...(data.joiningDate !== undefined ? { joiningDate: data.joiningDate ? new Date(String(data.joiningDate)) : null } : {}),
        ...(data.joiningTime !== undefined ? { joiningTime: str(data.joiningTime) } : {}),
        ...(data.image !== undefined ? { image: str(data.image) } : {}),
      };
    },
  },
};

export const listHrEntities = async (key: "companies" | "employees", query: Record<string, unknown> = {}) => {
  const cfg = HR_ENTITIES[key];
  const filter: Filter = {
    ...baseListFilter(query),
    ...searchFilter(str(query.search), cfg.searchFields),
  };

  if (key === "employees") {
    if (query.companyId && str(query.companyId).toLowerCase() !== "all") {
      const cid = await resolveCompanyId(query.companyId);
      if (cid) filter.companyId = cid;
    }
    if (query.stage && str(query.stage).toLowerCase() !== "all") {
      const st = normalizeStage(query.stage);
      if (st) filter.stage = st;
    }
  }

  const paging = readPagination(query, 20, false);
  const base = cfg.model.find(filter).populate(cfg.populate).sort({ createdAt: -1 });
  const [rawRows, total] = await Promise.all([
    (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
    paging.isPaginated ? cfg.model.countDocuments(filter) : Promise.resolve(0),
  ]);

  let rows = rawRows as Array<Record<string, unknown>>;
  if (key === "companies" && rows.length) {
    const counts = await Employee.aggregate<{ _id: unknown; candidateCount: number; hiredCount: number }>([
      { $match: { isDeleted: false, companyId: { $in: rows.map((r) => r._id) } } },
      {
        $group: {
          _id: "$companyId",
          candidateCount: { $sum: 1 },
          hiredCount: { $sum: { $cond: [{ $eq: ["$stage", "Hired"] }, 1, 0] } },
        },
      },
    ]);
    const statsMap = new Map(counts.map((c) => [String(c._id), c]));
    rows = rows.map((c) => {
      const stats = statsMap.get(String(c._id));
      return { ...c, candidateCount: stats?.candidateCount ?? 0, hiredCount: stats?.hiredCount ?? 0 };
    });
  }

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

export const sendCandidateOffer = async (identifier: string, data: Record<string, unknown> = {}) => {
  const doc = await Employee.findOne(identifierFilter(identifier));
  if (!doc || doc.isDeleted) throw AppError.notFound("Candidate not found");
  doc.stage = "Offer Sent";
  doc.offerSentAt = new Date();
  if (data.offerNote !== undefined) doc.offerNote = str(data.offerNote);
  if (data.joiningDate !== undefined) doc.joiningDate = data.joiningDate ? new Date(String(data.joiningDate)) : null;
  if (data.salary !== undefined || data.expectedSalary !== undefined) {
    doc.salary = Math.max(0, toNumber(data.salary ?? data.expectedSalary));
  }
  await doc.save();
  return doc.populate(HR_ENTITIES.employees.populate);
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
