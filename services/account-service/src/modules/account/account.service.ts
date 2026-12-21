import type { Model, PopulateOptions } from "mongoose";
import {
  AccountCompany,
  AccountInvoice,
  AccountTransaction,
  INVOICE_STATUSES,
  TRANSACTION_TYPES,
} from "../../../../../shared/models";
import {
  AppError,
  CREATOR_POPULATE,
  baseListFilter,
  bulkFilter,
  cache,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  mergeScopeFilter,
  pagedResult,
  readBulkIds,
  readPagination,
  resolveAccountantField,
  resolveUserObjectId,
  searchFilter,
  str,
  toBool,
  toNumber,
  type Filter,
} from "../../../../../shared/utils";

const CACHE_NS = "account";
export type AccountEntityKey = "companies" | "transactions" | "invoices";

const REALTIME_MAP: Record<AccountEntityKey, string> = {
  companies: "AccountCompany",
  transactions: "AccountTransaction",
  invoices: "AccountInvoice",
};

const emitAccountRealtime = (
  key: AccountEntityKey,
  action: string,
  data: Record<string, unknown> = {}
) => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: REALTIME_MAP[key],
    action,
    broadcastAll: true,
    data,
  });
};

const BASE_POPULATE: PopulateOptions[] = [
  { path: "createdBy", select: CREATOR_POPULATE },
  { path: "accountantBy", select: CREATOR_POPULATE },
];
const COMPANY_SELECT = "id companyName panVat email phone address";

const resolveCompanyId = async (val: unknown) => {
  const s = str(
    typeof val === "object" && val !== null
      ? (val as { _id?: unknown; id?: unknown })._id ?? (val as { id?: unknown }).id
      : val
  );
  if (!s || s.toLowerCase() === "all") return null;
  if (isObjectId(s)) return s;
  const cmp = await AccountCompany.findOne({ id: s, isDeleted: false }).select("_id").lean();
  return cmp?._id ?? null;
};

const resolveAccountantScope = async (query: Record<string, unknown>): Promise<Filter | null> => {
  const raw = str(query.accountantBy || query.accountantId || query.accountant);
  if (!raw || raw.toLowerCase() === "all") return null;
  const oid = await resolveUserObjectId(raw);
  if (!oid) return { _id: { $in: [] } };
  return { $or: [{ accountantBy: oid }, { accountantBy: null, createdBy: oid }] };
};

const calcInvoiceTotals = (items: Array<{ qty?: number; rate?: number }> = [], taxRate = 0) => {
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item?.qty) || 0) * (Number(item?.rate) || 0),
    0
  );
  const tax = (subtotal * (Number(taxRate) || 0)) / 100;
  return { subtotal, tax, total: subtotal + tax };
};

interface AccountEntityConfig {
  model: Model<any>;
  listKey: string;
  label: string;
  nameField: string;
  searchFields: readonly string[];
  populate: PopulateOptions[];
  prepareBody: (data: Record<string, unknown>, isCreate: boolean) => Promise<Record<string, unknown>>;
}

export const ACCOUNT_ENTITIES: Record<AccountEntityKey, AccountEntityConfig> = {
  companies: {
    model: AccountCompany,
    listKey: "companies",
    label: "Company",
    nameField: "companyName",
    searchFields: ["id", "companyName", "panVat", "email", "phone", "address"],
    populate: BASE_POPULATE,
    prepareBody: async (data, isCreate) => {
      const name = str(data.companyName ?? data.name);
      if (isCreate && !name) throw AppError.badRequest("Company name is required");
      const rawPan = data.panVat ?? data.pan;
      return {
        ...(name ? { companyName: name } : {}),
        ...(rawPan !== undefined ? { panVat: str(rawPan) } : {}),
        ...(data.email !== undefined ? { email: str(data.email).toLowerCase() } : {}),
        ...(data.phone !== undefined ? { phone: str(data.phone) } : {}),
        ...(data.address !== undefined ? { address: str(data.address) } : {}),
        ...(data.description !== undefined ? { description: str(data.description) } : {}),
      };
    },
  },
  transactions: {
    model: AccountTransaction,
    listKey: "transactions",
    label: "Transaction",
    nameField: "party",
    searchFields: ["id", "party", "category", "type", "date", "notes"],
    populate: [...BASE_POPULATE, { path: "companyId", select: COMPANY_SELECT }],
    prepareBody: async (data, isCreate) => {
      const companyId = data.companyId !== undefined ? await resolveCompanyId(data.companyId) : undefined;
      if (isCreate && !companyId) throw AppError.badRequest("Valid company is required");
      const type =
        data.type !== undefined
          ? TRANSACTION_TYPES.find((t) => t.toLowerCase() === str(data.type).toLowerCase())
          : undefined;
      if (data.type !== undefined && !type) throw AppError.badRequest("Invalid transaction type");
      const party = data.party !== undefined ? str(data.party) : undefined;
      if (isCreate && !party) throw AppError.badRequest("Party / Description is required");
      const amount = data.amount !== undefined ? Math.max(0, toNumber(data.amount)) : undefined;
      if (isCreate && (!amount || amount <= 0)) throw AppError.badRequest("Valid positive amount is required");

      return {
        ...(companyId ? { companyId } : {}),
        ...(data.date !== undefined ? { date: str(data.date) || new Date().toISOString().slice(0, 10) } : {}),
        ...(type ? { type } : {}),
        ...(data.category !== undefined ? { category: str(data.category) || "Other" } : {}),
        ...(party !== undefined ? { party } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(data.notes !== undefined ? { notes: str(data.notes) } : {}),
      };
    },
  },
  invoices: {
    model: AccountInvoice,
    listKey: "invoices",
    label: "Invoice",
    nameField: "invoiceNo",
    searchFields: ["id", "invoiceNo", "client", "status", "date", "dueDate"],
    populate: [...BASE_POPULATE, { path: "companyId", select: COMPANY_SELECT }],
    prepareBody: async (data, isCreate) => {
      const companyId = data.companyId !== undefined ? await resolveCompanyId(data.companyId) : undefined;
      if (isCreate && !companyId) throw AppError.badRequest("Valid company is required");
      const client = data.client !== undefined ? str(data.client) : undefined;
      if (isCreate && !client) throw AppError.badRequest("Client name is required");
      const status =
        data.status !== undefined
          ? INVOICE_STATUSES.find((s) => s.toLowerCase() === str(data.status).toLowerCase())
          : undefined;
      if (data.status !== undefined && !status) throw AppError.badRequest("Invalid invoice status");

      let items: Array<{ description: string; qty: number; rate: number }> | undefined;
      if (Array.isArray(data.items)) {
        items = data.items
          .map((item: any) => ({
            description: str(item?.description),
            qty: Math.max(0, toNumber(item?.qty ?? 1)),
            rate: Math.max(0, toNumber(item?.rate ?? 0)),
          }))
          .filter((item) => item.description);
        if (isCreate && !items.length) throw AppError.badRequest("At least one valid line item is required");
      }

      return {
        ...(companyId ? { companyId } : {}),
        ...(data.invoiceNo !== undefined ? { invoiceNo: str(data.invoiceNo) } : {}),
        ...(client !== undefined ? { client } : {}),
        ...(data.date !== undefined ? { date: str(data.date) || new Date().toISOString().slice(0, 10) } : {}),
        ...(data.dueDate !== undefined ? { dueDate: str(data.dueDate) } : {}),
        ...(data.taxRate !== undefined ? { taxRate: Math.max(0, toNumber(data.taxRate)) } : {}),
        ...(status ? { status, ...(status === "Paid" ? { paidAt: new Date() } : {}) } : {}),
        ...(items ? { items } : {}),
        ...(data.notes !== undefined ? { notes: str(data.notes) } : {}),
      };
    },
  },
};

export const listAccountEntities = async (key: AccountEntityKey, query: Record<string, unknown> = {}) =>
  cache.wrap(
    CACHE_NS,
    { key, ...query },
    async () => {
      const cfg = ACCOUNT_ENTITIES[key];
      const filter: Filter = {
        ...baseListFilter(query),
        ...searchFilter(str(query.search), cfg.searchFields),
      };

      const scope = await resolveAccountantScope(query);
      mergeScopeFilter(filter, scope);

      if (key === "transactions" || key === "invoices") {
        if (query.companyId && str(query.companyId).toLowerCase() !== "all") {
          const cid = await resolveCompanyId(query.companyId);
          if (cid) filter.companyId = cid;
        }
      }
      if (key === "transactions") {
        const typeFilter = str(query.type).toLowerCase();
        if (typeFilter && typeFilter !== "all") {
          const matchedType = TRANSACTION_TYPES.find((t) => t.toLowerCase() === typeFilter);
          if (matchedType) filter.type = matchedType;
        }
        const catFilter = str(query.category);
        if (catFilter && catFilter.toLowerCase() !== "all") filter.category = catFilter;
      }
      if (key === "invoices") {
        const stFilter = str(query.status).toLowerCase();
        if (stFilter && stFilter !== "all") {
          const matchedSt = INVOICE_STATUSES.find((s) => s.toLowerCase() === stFilter);
          if (matchedSt) filter.status = matchedSt;
        }
      }

      const paging = readPagination(query, 20, false);
      const sortOrder: Record<string, -1 | 1> = key === "companies" ? { createdAt: -1 } : { date: -1, createdAt: -1 };
      const base = cfg.model.find(filter).populate(cfg.populate).sort(sortOrder);
      const [rawRows, total] = await Promise.all([
        (paging.isPaginated ? base.skip(paging.skip).limit(paging.limit) : base).lean(),
        paging.isPaginated ? cfg.model.countDocuments(filter) : Promise.resolve(0),
      ]);

      let rows = rawRows as Array<Record<string, unknown>>;
      if (key === "companies" && rows.length) {
        const companyIds = rows.map((r) => r._id);
        const [txnAgg, invRows] = await Promise.all([
          AccountTransaction.aggregate<{
            _id: unknown;
            transactionCount: number;
            totalIncome: number;
            totalExpense: number;
          }>([
            { $match: { isDeleted: false, companyId: { $in: companyIds } } },
            {
              $group: {
                _id: "$companyId",
                transactionCount: { $sum: 1 },
                totalIncome: { $sum: { $cond: [{ $eq: ["$type", "Income"] }, "$amount", 0] } },
                totalExpense: { $sum: { $cond: [{ $eq: ["$type", "Expense"] }, "$amount", 0] } },
              },
            },
          ]),
          AccountInvoice.find({ isDeleted: false, companyId: { $in: companyIds } } as Filter)
            .select("companyId status taxRate items")
            .lean<Array<{ companyId: unknown; status: string; taxRate?: number; items?: Array<{ qty?: number; rate?: number }> }>>(),
        ]);

        const txnMap = new Map(txnAgg.map((t) => [String(t._id), t]));
        const invMap = new Map<string, { invoiceCount: number; unpaidInvoiceCount: number; receivable: number }>();

        for (const inv of invRows) {
          const cid = String(inv.companyId);
          const cur = invMap.get(cid) || { invoiceCount: 0, unpaidInvoiceCount: 0, receivable: 0 };
          cur.invoiceCount += 1;
          if (inv.status === "Unpaid") {
            cur.unpaidInvoiceCount += 1;
            cur.receivable += calcInvoiceTotals(inv.items as any, Number(inv.taxRate) || 0).total;
          }
          invMap.set(cid, cur);
        }

        rows = rows.map((c) => {
          const cid = String(c._id);
          const tStats = txnMap.get(cid);
          const iStats = invMap.get(cid);
          const totalIncome = tStats?.totalIncome ?? 0;
          const totalExpense = tStats?.totalExpense ?? 0;
          return {
            ...c,
            transactionCount: tStats?.transactionCount ?? 0,
            invoiceCount: iStats?.invoiceCount ?? 0,
            unpaidInvoiceCount: iStats?.unpaidInvoiceCount ?? 0,
            totalIncome,
            totalExpense,
            netProfit: totalIncome - totalExpense,
            receivable: iStats?.receivable ?? 0,
          };
        });
      } else if (key === "invoices" && rows.length) {
        rows = rows.map((inv) => {
          const totals = calcInvoiceTotals(inv.items as any, Number(inv.taxRate) || 0);
          return { ...inv, ...totals, invoiceNo: inv.invoiceNo || inv.id };
        });
      }

      return paging.isPaginated ? pagedResult(cfg.listKey, rows, total, paging) : rows;
    },
    60
  );

export const getAccountEntityById = async (key: AccountEntityKey, identifier: string) => {
  const cfg = ACCOUNT_ENTITIES[key];
  const doc = await cfg.model
    .findOne(identifierFilter(identifier, (v) => [{ [cfg.nameField]: exactCi(v) }]))
    .populate(cfg.populate);
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);
  return doc;
};

export const createAccountEntity = async (
  key: AccountEntityKey,
  data: Record<string, unknown>,
  authUserId?: string
) => {
  const cfg = ACCOUNT_ENTITIES[key];
  const [prepared, creatorId, accountantById] = await Promise.all([
    cfg.prepareBody(data, true),
    resolveUserObjectId(data.createdBy ?? authUserId),
    resolveAccountantField(data),
  ]);

  const created = await cfg.model.create({
    ...prepared,
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isDeleted: data.isDeleted !== undefined ? toBool(data.isDeleted) : false,
    createdBy: creatorId ?? null,
    accountantBy: accountantById ?? null,
  });

  if (key === "invoices" && !created.invoiceNo) {
    created.invoiceNo = created.id;
    await created.save();
  }

  cache.invalidate(CACHE_NS);
  const populated = await created.populate(cfg.populate);
  emitAccountRealtime(key, "created", { id: created.id, _id: String(created._id) });
  if (key !== "companies") emitAccountRealtime("companies", "updated", { id: String(created.companyId) });
  return populated;
};

export const updateAccountEntity = async (
  key: AccountEntityKey,
  identifier: string,
  data: Record<string, unknown>
) => {
  const cfg = ACCOUNT_ENTITIES[key];
  const [doc, prepared, accountantById] = await Promise.all([
    cfg.model.findOne(identifierFilter(identifier, (v) => [{ [cfg.nameField]: exactCi(v) }])),
    cfg.prepareBody(data, false),
    resolveAccountantField(data),
  ]);
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);

  Object.assign(doc, prepared);
  if (data.isActive !== undefined) doc.isActive = toBool(data.isActive);
  if (data.isDeleted !== undefined) doc.isDeleted = toBool(data.isDeleted);
  if (accountantById !== undefined) doc.accountantBy = accountantById;

  await doc.save();
  cache.invalidate(CACHE_NS);
  const populated = await doc.populate(cfg.populate);
  emitAccountRealtime(key, "updated", { id: doc.id, _id: String(doc._id) });
  if (key !== "companies") emitAccountRealtime("companies", "updated", { id: String(doc.companyId) });
  return populated;
};

export const markInvoicePaid = async (identifier: string, authUserId?: string) => {
  const invoice = await AccountInvoice.findOne(
    identifierFilter(identifier, (v) => [{ invoiceNo: exactCi(v) }])
  );
  if (!invoice || invoice.isDeleted) throw AppError.notFound("Invoice not found");

  if (invoice.status !== "Paid") {
    invoice.status = "Paid";
    invoice.paidAt = new Date();
    await invoice.save();

    const { total } = calcInvoiceTotals(invoice.items as any, Number(invoice.taxRate) || 0);
    const creatorId = (await resolveUserObjectId(authUserId)) ?? invoice.createdBy;
    await AccountTransaction.create({
      companyId: invoice.companyId,
      date: new Date().toISOString().slice(0, 10),
      type: "Income",
      category: "Invoice Payment",
      party: `${invoice.client} (${invoice.invoiceNo || invoice.id})`,
      amount: Math.round(total),
      invoiceId: invoice._id,
      isActive: true,
      isDeleted: false,
      createdBy: creatorId ?? null,
      accountantBy: invoice.accountantBy ?? null,
    });
  }

  cache.invalidate(CACHE_NS);
  const populated = await invoice.populate(ACCOUNT_ENTITIES.invoices.populate);
  emitAccountRealtime("invoices", "updated", { id: invoice.id, _id: String(invoice._id), status: "Paid" });
  emitAccountRealtime("transactions", "created", { companyId: String(invoice.companyId) });
  emitAccountRealtime("companies", "updated", { id: String(invoice.companyId) });
  return populated;
};

export const deleteAccountEntity = async (
  key: AccountEntityKey,
  identifier: string,
  permanent = false
) => {
  const cfg = ACCOUNT_ENTITIES[key];
  const doc = await cfg.model.findOne(identifierFilter(identifier));
  if (!doc) throw AppError.notFound(`${cfg.label} not found`);

  cache.invalidate(CACHE_NS);
  if (permanent || doc.isDeleted) {
    await cfg.model.deleteOne({ _id: doc._id });
    emitAccountRealtime(key, "deleted", { id: doc.id, permanent: true });
    if (key !== "companies") emitAccountRealtime("companies", "updated", {});
    return { id: doc.id, deleted: true, permanent: true };
  }

  doc.isDeleted = true;
  await doc.save();
  emitAccountRealtime(key, "deleted", { id: doc.id, permanent: false });
  if (key !== "companies") emitAccountRealtime("companies", "updated", {});
  return doc;
};

export const bulkDeleteAccountEntities = async (key: AccountEntityKey, body: unknown) => {
  const cfg = ACCOUNT_ENTITIES[key];
  const ids = readBulkIds(body, "ids");
  if (!ids.length) throw AppError.badRequest(`No ${cfg.label.toLowerCase()} IDs provided`);

  const filter = bulkFilter(ids);
  cache.invalidate(CACHE_NS);
  if (isPermanent(body)) {
    const res = await cfg.model.deleteMany(filter);
    emitAccountRealtime(key, "deleted", { count: res.deletedCount, permanent: true });
    if (key !== "companies") emitAccountRealtime("companies", "updated", {});
    return { deletedCount: res.deletedCount, permanent: true };
  }

  const res = await cfg.model.updateMany(filter, { isDeleted: true });
  emitAccountRealtime(key, "deleted", { count: res.modifiedCount, permanent: false });
  if (key !== "companies") emitAccountRealtime("companies", "updated", {});
  return { deletedCount: res.modifiedCount, permanent: false };
};
