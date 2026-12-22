import mongoose from "mongoose";
import { ENV } from "../../../../../shared/config/env";
import { Notification, User } from "../../../../../shared/models";
import type { AuthUser } from "../../../../../shared/types/express";
import {
  AppError,
  appendAndFilter,
  emitRealtimeEvent,
  identifierFilter,
  LIST_TIEBREAKER_SORT,
  logger,
  readCursor,
  readPagination,
  resolveCursorFilter,
  str,
  toBool,
  type Filter,
} from "../../../../../shared/utils";

const ADMIN_ROLES = new Set(["admin", "dev admin", "dev_admin", "devadmin", "developer", "superadmin", "super admin", "super_admin"]);

const SERVICE_TARGETS: Record<string, { url: string; path: string; label: string }> = {
  Product: { url: ENV.PRODUCT_SERVICE_URL, path: "/api/products", label: "Product" },
  ProductCategory: { url: ENV.PRODUCT_SERVICE_URL, path: "/api/product-categories", label: "Product Category" },
  Blog: { url: ENV.BLOG_SERVICE_URL, path: "/api/blogs", label: "Blog" },
  BlogCategory: { url: ENV.BLOG_SERVICE_URL, path: "/api/blog-categories", label: "Blog Category" },
  SEO: { url: ENV.SEO_SERVICE_URL, path: "/api/seo", label: "SEO" },
  CmsPage: { url: ENV.CMS_SERVICE_URL, path: "/api/cms", label: "CMS Page" },
  Lead: { url: ENV.LEADS_SERVICE_URL, path: "/api/leads", label: "Lead" },
  Location: { url: ENV.LOCATION_SERVICE_URL, path: "/api/locations", label: "Location" },
  User: { url: ENV.USER_SERVICE_URL, path: "/api/users", label: "User" },
  Role: { url: ENV.ROLE_SERVICE_URL, path: "/api/roles", label: "Role" },
  Project: { url: ENV.PROJECT_SERVICE_URL, path: "/api/projects", label: "Project" },
  SocialPost: { url: ENV.SOCIAL_SERVICE_URL, path: "/api/social", label: "Social Post" },
  Schedule: { url: ENV.SCHEDULER_SERVICE_URL, path: "/api/schedules", label: "Schedule" },
  Company: { url: ENV.HR_SERVICE_URL, path: "/api/companies", label: "Company" },
  Employee: { url: ENV.HR_SERVICE_URL, path: "/api/employees", label: "Employee" },
};

const isAdminRole = (role = ""): boolean => {
  const low = role.toLowerCase().trim();
  return Boolean(low && (ADMIN_ROLES.has(low) || low.includes("admin")));
};

const visibilityFilter = (user: AuthUser): Filter => {
  const userObjId = mongoose.isValidObjectId(user.id) ? new mongoose.Types.ObjectId(user.id) : null;
  const notCleared: Filter = userObjId ? { clearedBy: { $ne: userObjId } } : {};
  const roleLow = String(user.role || "").toLowerCase().trim();
  if (isAdminRole(user.role)) {
    return {
      isDeleted: false,
      ...notCleared,
      $or: [{ recipientRole: "admin" }, ...(userObjId ? [{ recipientUserId: userObjId }, { actorId: userObjId }] : [])],
    };
  }
  const orClauses: Filter[] = [];
  if (userObjId) orClauses.push({ recipientUserId: userObjId }, { actorId: userObjId });
  if (roleLow) orClauses.push({ recipientRole: roleLow, recipientUserId: null });
  return orClauses.length
    ? { isDeleted: false, ...notCleared, $or: orClauses }
    : { isDeleted: false, _id: new mongoose.Types.ObjectId("000000000000000000000000") };
};

const formatNotification = <T extends Record<string, unknown>>(n: T, userId: string): T & { unread: boolean } => {
  const readList = Array.isArray(n.readBy) ? n.readBy : [];
  return {
    ...n,
    unread: !readList.some((r) => String(r) === userId),
  };
};

export const getNotifications = async (
  user: AuthUser,
  query: { page?: unknown; limit?: unknown; lastId?: unknown; unreadOnly?: unknown } = {}
) => {
  const filter = visibilityFilter(user);
  const userObjId = mongoose.isValidObjectId(user.id) ? new mongoose.Types.ObjectId(user.id) : null;
  const unreadFilter: Filter = userObjId ? { ...filter, readBy: { $ne: userObjId } } : filter;
  const listFilter: Filter = toBool(query.unreadOnly) ? unreadFilter : { ...filter };
  const cursor = readCursor(query.lastId);
  const { limit, skip, page } = readPagination(query, 30, true);

  if (cursor.enabled) {
    const cursorClause = await resolveCursorFilter(Notification, cursor, -1);
    appendAndFilter(listFilter, cursorClause);
    const [rawRows, unreadCount] = await Promise.all([
      Notification.find(listFilter).sort(LIST_TIEBREAKER_SORT).limit(limit + 1).lean(),
      Notification.countDocuments(unreadFilter),
    ]);
    const hasMore = rawRows.length > limit;
    const rows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const lastItem = rows[rows.length - 1] as { _id?: unknown } | undefined;
    const nextCursor = hasMore && lastItem?._id ? String(lastItem._id) : null;
    const notifications = rows.map((n) => formatNotification(n as unknown as Record<string, unknown>, String(user.id)));
    return { notifications, unreadCount, limit, hasMore, nextCursor };
  }

  const [rows, total, unreadCount] = await Promise.all([
    Notification.find(listFilter).sort(LIST_TIEBREAKER_SORT).skip(skip).limit(limit).lean(),
    Notification.countDocuments(listFilter),
    Notification.countDocuments(unreadFilter),
  ]);

  const notifications = rows.map((n) => formatNotification(n as unknown as Record<string, unknown>, String(user.id)));
  return { notifications, unreadCount, total, page, limit };
};

export const markAsRead = async (id: string, user: AuthUser) => {
  const userObjId = mongoose.isValidObjectId(user.id) ? new mongoose.Types.ObjectId(user.id) : null;
  const updated = await Notification.findOneAndUpdate(
    { ...identifierFilter(id), isDeleted: false },
    userObjId ? { $addToSet: { readBy: userObjId } } : {},
    { new: true }
  ).lean();
  if (!updated) throw AppError.notFound("Notification not found");
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Notification", action: "read", targetUserIds: [String(user.id)] });
  return formatNotification(updated as unknown as Record<string, unknown>, String(user.id));
};

export const markAllAsRead = async (user: AuthUser) => {
  if (!mongoose.isValidObjectId(user.id)) return { modifiedCount: 0 };
  const userObjId = new mongoose.Types.ObjectId(user.id);
  const res = await Notification.updateMany(
    { ...visibilityFilter(user), readBy: { $ne: userObjId } },
    { $addToSet: { readBy: userObjId } }
  );
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Notification", action: "read_all", targetUserIds: [String(user.id)] });
  return { modifiedCount: res.modifiedCount };
};

export const clearAll = async (user: AuthUser) => {
  if (!mongoose.isValidObjectId(user.id)) return { modifiedCount: 0 };
  const userObjId = new mongoose.Types.ObjectId(user.id);
  const res = await Notification.updateMany(
    visibilityFilter(user),
    { $addToSet: { readBy: userObjId, clearedBy: userObjId } }
  );
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Notification", action: "clear_all", targetUserIds: [String(user.id)] });
  return { modifiedCount: res.modifiedCount };
};

export const respondToAction = async (
  id: string,
  rawAction: unknown,
  user: AuthUser,
  authHeader?: string
) => {
  if (!isAdminRole(user.role)) {
    throw AppError.forbidden("Only admins can accept or decline status requests");
  }

  const normalized = str(rawAction).toLowerCase();
  if (!["accept", "accepted", "decline", "declined"].includes(normalized)) {
    throw AppError.badRequest("action must be 'accept' or 'decline'");
  }
  const isAccepted = normalized === "accept" || normalized === "accepted";

  const notification = await Notification.findOne({ ...identifierFilter(id), isDeleted: false });
  if (!notification) throw AppError.notFound("Notification not found");

  const target = SERVICE_TARGETS[notification.entityType];
  if (!target || !notification.entityId) {
    throw AppError.badRequest("Notification target entity cannot be updated");
  }

  const endpoint = `${target.url}${notification.servicePath || target.path}/${notification.entityId}`;
  const updateBody: Record<string, unknown> = {
    isActive: isAccepted,
    ...(notification.entityType === "Product" ? { severity: isAccepted ? "approved" : "rejected" } : {}),
  };

  const upstream = await fetch(endpoint, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
      "x-skip-notification": "1",
    },
    body: JSON.stringify(updateBody),
    signal: AbortSignal.timeout(10000),
  });

  if (!upstream.ok) {
    const errPayload = (await upstream.json().catch(() => ({}))) as { message?: string };
    throw AppError.badRequest(errPayload.message || `Failed to update ${target.label} status (${upstream.status})`);
  }

  const adminObjId = mongoose.isValidObjectId(user.id) ? new mongoose.Types.ObjectId(user.id) : null;
  notification.actionStatus = isAccepted ? "accepted" : "declined";
  notification.requiresAction = false;
  if (adminObjId && !notification.readBy.some((r) => String(r) === String(adminObjId))) {
    notification.readBy.push(adminObjId);
  }
  await notification.save();

  let adminName = "Admin";
  let adminAvatar = "";
  if (adminObjId) {
    const adminDoc = await User.findById(adminObjId).select("fullname name image avatar").lean();
    if (adminDoc) {
      const a = adminDoc as unknown as Record<string, unknown>;
      adminName = String(a.fullname || a.name || "Admin");
      adminAvatar = String(a.image || a.avatar || "");
    }
  }

  if (notification.actorId) {
    await Notification.create({
      actorId: adminObjId,
      actorName: adminName,
      actorRole: user.role,
      actorAvatar: adminAvatar,
      recipientRole: notification.actorRole || "vendor",
      recipientUserId: notification.actorId,
      action: "status_changed",
      actionText: `${isAccepted ? "accepted" : "declined"} your ${target.label}`,
      entityType: notification.entityType,
      entityId: notification.entityId,
      targetName: notification.targetName,
      context: `${target.label} • Status: ${isAccepted ? "Active" : "Inactive"}`,
      servicePath: notification.servicePath || target.path,
      requiresAction: false,
      actionStatus: isAccepted ? "accepted" : "declined",
    });
  }

  logger.info(`NOTIFICATION_ACTION [${notification.id}]: ${notification.actionStatus} by ${adminName}`);
  const targetIds = [String(user.id), ...(notification.actorId ? [String(notification.actorId)] : [])];
  void emitRealtimeEvent({ event: "realtime:update", entityType: "Notification", action: notification.actionStatus, targetUserIds: targetIds, targetRoles: ["admin"] });
  void emitRealtimeEvent({ event: "realtime:update", entityType: notification.entityType, action: "status_changed", targetUserIds: targetIds, targetRoles: ["admin", String(notification.actorRole || "vendor").toLowerCase()] });
  return formatNotification(
    notification.toObject() as unknown as Record<string, unknown> & { actionStatus: string },
    String(user.id)
  );
};

export const deleteNotification = async (id: string) => {
  const doc = await Notification.findOneAndUpdate(
    { ...identifierFilter(id), isDeleted: false },
    { isDeleted: true },
    { new: true }
  ).lean();
  if (!doc) throw AppError.notFound("Notification not found");
  return doc;
};
