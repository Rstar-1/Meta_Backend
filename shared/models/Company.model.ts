import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

const companySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // CMP-001
    companyName: { type: String, required: true, trim: true },
    industry: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    address: { type: String, default: "", trim: true },
    signatoryName: { type: String, default: "", trim: true },
    signatoryTitle: { type: String, default: "", trim: true },
    website: { type: String, default: "", trim: true },
    image: { type: String, default: "" },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    hrBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(companySchema, "name", "companyName");
aliasVirtual(companySchema, "authorisedSignatory", "signatoryName");
aliasVirtual(companySchema, "HrBy", "hrBy");
applySequentialId(companySchema, "CMP", "companies");

export const Company = model("Company", companySchema, "companies");
export type ICompany = InferSchemaType<typeof companySchema>;
