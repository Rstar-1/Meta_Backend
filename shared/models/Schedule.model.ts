import { Schema, model, type InferSchemaType } from "mongoose";
import { aliasVirtual, applySequentialId, withVirtuals } from "../utils/helpers";

export const SCHEDULE_PRIORITIES = ["low", "medium", "high"] as const;
export const SCHEDULE_PUBLISH_STATUSES = ["Scheduled", "Published", "Failed", "Paused"] as const;

const scheduleSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // SCH-001
    title: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true, default: "Vendor" },
    category: { type: String, required: true, trim: true, default: "Products" },
    priority: { type: String, enum: SCHEDULE_PRIORITIES, default: "medium" },
    scheduledAt: { type: Date, required: true },
    description: { type: String, default: "", trim: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    publishStatus: { type: String, enum: SCHEDULE_PUBLISH_STATUSES, default: "Scheduled" },
    publishedAt: { type: Date, default: null },
    publishedEntityId: { type: String, default: "", trim: true },
    publishError: { type: String, default: "", trim: true },
    actorRole: { type: String, default: "vendor", trim: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  withVirtuals
);

aliasVirtual(scheduleSchema, "VendorBy", "vendorBy");
scheduleSchema.index({ publishStatus: 1, scheduledAt: 1, isDeleted: 1 });
scheduleSchema.index({ isDeleted: 1, role: 1, scheduledAt: -1, createdAt: -1 });
scheduleSchema.index({ isDeleted: 1, scheduledAt: -1, createdAt: -1 });
applySequentialId(scheduleSchema, "SCH", "schedules");

export const Schedule = model("Schedule", scheduleSchema, "schedules");
export type ISchedule = InferSchemaType<typeof scheduleSchema>;
