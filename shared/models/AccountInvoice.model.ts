import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

export const INVOICE_STATUSES = ["Paid", "Unpaid"] as const;

const invoiceItemSchema = new Schema(
  {
    description: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 0, default: 1 },
    rate: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false }
);

const accountInvoiceSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // INV-001
    invoiceNo: { type: String, default: "", trim: true },
    companyId: { type: Schema.Types.ObjectId, ref: "AccountCompany", required: true, index: true },
    client: { type: String, required: true, trim: true },
    date: { type: String, default: () => new Date().toISOString().slice(0, 10), trim: true },
    dueDate: { type: String, default: "", trim: true },
    taxRate: { type: Number, default: 13, min: 0 },
    status: { type: String, enum: INVOICE_STATUSES, default: "Unpaid", index: true },
    items: { type: [invoiceItemSchema], default: [] },
    notes: { type: String, default: "", trim: true },
    paidAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    accountantBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(accountInvoiceSchema, "AccountantBy", "accountantBy");
applySequentialId(accountInvoiceSchema, "INV", "account_invoices");

export const AccountInvoice = model("AccountInvoice", accountInvoiceSchema, "account_invoices");
export type IAccountInvoice = InferSchemaType<typeof accountInvoiceSchema>;
