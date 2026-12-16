import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

const locationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // LOC-001
    title: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, default: "Paris" },
    address: { type: String, default: "", trim: true },
    pinLabel: { type: String, default: "", trim: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, default: 4.5, min: 0, max: 5 },
    mapType: { type: String, enum: ["landmark", "pill"], default: "landmark" },
    image: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    role: { type: String, trim: true, lowercase: true, default: "vendor" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    hrBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    managerBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    accountantBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

locationSchema.index({ isDeleted: 1, createdAt: -1 });
locationSchema.index({ vendorBy: 1, isDeleted: 1 });
locationSchema.index({ role: 1, isDeleted: 1 });

aliasVirtual(locationSchema, "VendorBy", "vendorBy");
aliasVirtual(locationSchema, "HrBy", "hrBy");
aliasVirtual(locationSchema, "ManagerBy", "managerBy");
aliasVirtual(locationSchema, "AccountantBy", "accountantBy");
aliasVirtual(locationSchema, "name", "title");
applySequentialId(locationSchema, "LOC", "locations");

export const Location = model("Location", locationSchema, "locations");
export type ILocation = InferSchemaType<typeof locationSchema>;
