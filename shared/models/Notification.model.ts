import { Schema, model, type InferSchemaType } from "mongoose";
import { applySequentialId, withVirtuals } from "../utils/helpers";

const notificationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, trim: true }, // NTF-001
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorName: { type: String, default: "System", trim: true },
    actorRole: { type: String, default: "", trim: true },
    actorAvatar: { type: String, default: "" },
    recipientRole: { type: String, default: "", trim: true, index: true },
    recipientUserId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    action: {
      type: String,
      enum: ["created", "updated", "deleted", "status_changed"],
      required: true,
    },
    actionText: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, default: "", trim: true },
    targetName: { type: String, default: "", trim: true },
    context: { type: String, default: "", trim: true },
    servicePath: { type: String, default: "", trim: true },
    requiresAction: { type: Boolean, default: false },
    actionStatus: {
      type: String,
      enum: ["none", "pending", "accepted", "declined"],
      default: "none",
    },
    readBy: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    clearedBy: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
  },
  withVirtuals
);

notificationSchema.index({ createdAt: -1 });
applySequentialId(notificationSchema, "NTF", "notifications");

export const Notification = model("Notification", notificationSchema, "notifications");
export type INotification = InferSchemaType<typeof notificationSchema>;
