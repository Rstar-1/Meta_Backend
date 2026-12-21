import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

const accountCompanySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // ACC-001
    companyName: { type: String, required: true, trim: true },
    panVat: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    phone: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    accountantBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(accountCompanySchema, "name", "companyName");
aliasVirtual(accountCompanySchema, "AccountantBy", "accountantBy");
applySequentialId(accountCompanySchema, "ACC", "account_companies");

export const AccountCompany = model("AccountCompany", accountCompanySchema, "account_companies");
export type IAccountCompany = InferSchemaType<typeof accountCompanySchema>;
