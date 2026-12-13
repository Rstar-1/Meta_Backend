import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applyListIndexes, applySequentialId, withVirtuals } from "../utils/helpers";

export const LEAD_SEVERITIES = ["high", "medium", "low"] as const;
export type LeadSeverity = (typeof LEAD_SEVERITIES)[number];

export const LEAD_CATEGORIES = ["enquiry", "manual"] as const;
export type LeadCategory = (typeof LEAD_CATEGORIES)[number];

const leadSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    category: {
      type: String,
      enum: LEAD_CATEGORIES,
      default: "enquiry",
      lowercase: true,
      trim: true,
    },
    quantity: {
      type: Number,
      default: 1,
    },
    name: { type: String, default: "", trim: true },
    mobile: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    location: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    severity: { type: String, enum: LEAD_SEVERITIES, default: "low", lowercase: true, trim: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    clientKey: { type: String, trim: true, default: null },
  },
  withVirtuals
);

aliasVirtual(leadSchema, "leadFullName", "name");
aliasVirtual(leadSchema, "mobileNumber", "mobile");
aliasVirtual(leadSchema, "emailAddress", "email");
aliasVirtual(leadSchema, "publishedStatus", "isActive");
aliasVirtual(leadSchema, "VendorBy", "vendorBy");
aliasVirtual(leadSchema, "ClientKey", "clientKey");
leadSchema.virtual("requirementDetails").get(function () {
  return this.notes || this.description;
});

applySequentialId(leadSchema, "LED", "leads");
applyListIndexes(leadSchema);

leadSchema.pre("validate", function () {
  if (this.category && !(LEAD_CATEGORIES as readonly string[]).includes(this.category)) {
    this.category = "enquiry";
  }
  if (this.notes && !this.description) this.description = this.notes;
  else if (this.description && !this.notes) this.notes = this.description;
});

export const Lead = model("Lead", leadSchema, "leads");
export type ILead = InferSchemaType<typeof leadSchema>;
