import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

export const TRANSACTION_TYPES = ["Income", "Expense"] as const;

const accountTransactionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // TXN-001
    companyId: { type: Schema.Types.ObjectId, ref: "AccountCompany", required: true, index: true },
    date: { type: String, default: () => new Date().toISOString().slice(0, 10), trim: true },
    type: { type: String, enum: TRANSACTION_TYPES, default: "Income", index: true },
    category: { type: String, default: "Other", trim: true },
    party: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0, default: 0 },
    notes: { type: String, default: "", trim: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: "AccountInvoice", default: null },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    accountantBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(accountTransactionSchema, "AccountantBy", "accountantBy");
applySequentialId(accountTransactionSchema, "TXN", "account_transactions");

export const AccountTransaction = model("AccountTransaction", accountTransactionSchema, "account_transactions");
export type IAccountTransaction = InferSchemaType<typeof accountTransactionSchema>;
