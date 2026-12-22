import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { ENV } from "../config/env";
import { Notification } from "../models/Notification.model";
import { User } from "../models/User.model";
import { verifyToken } from "../utils/jwt";
import { logger } from "../utils/logger";
import { emitRealtimeEvent } from "../utils/realtime";

interface EntityRouteMeta {
  prefix: string;
  entityType: string;
  label: string;
  servicePath: string;
}

const ENTITY_ROUTES: readonly EntityRouteMeta[] = [
  { prefix: "/api/product-categories", entityType: "ProductCategory", label: "Product Category", servicePath: "/api/product-categories" },
  { prefix: "/api/categories", entityType: "ProductCategory", label: "Product Category", servicePath: "/api/product-categories" },
  { prefix: "/api/blog-categories", entityType: "BlogCategory", label: "Blog Category", servicePath: "/api/blog-categories" },
  { prefix: "/api/blogs/categories", entityType: "BlogCategory", label: "Blog Category", servicePath: "/api/blog-categories" },
  { prefix: "/api/products", entityType: "Product", label: "Product", servicePath: "/api/products" },
  { prefix: "/api/blogs", entityType: "Blog", label: "Blog", servicePath: "/api/blogs" },
  { prefix: "/api/reviews", entityType: "Review", label: "Review", servicePath: "/api/reviews" },
  { prefix: "/api/seo", entityType: "SEO", label: "SEO", servicePath: "/api/seo" },
  { prefix: "/api/cms", entityType: "CmsPage", label: "CMS Page", servicePath: "/api/cms" },
  { prefix: "/api/leads", entityType: "Lead", label: "Lead", servicePath: "/api/leads" },
  { prefix: "/api/locations", entityType: "Location", label: "Location", servicePath: "/api/locations" },
  { prefix: "/api/users", entityType: "User", label: "User", servicePath: "/api/users" },
  { prefix: "/api/roles", entityType: "Role", label: "Role", servicePath: "/api/roles" },
  { prefix: "/api/projects", entityType: "Project", label: "Project", servicePath: "/api/projects" },
  { prefix: "/api/social", entityType: "SocialPost", label: "Social Post", servicePath: "/api/social" },
  { prefix: "/api/hostinger", entityType: "Hostinger", label: "Hostinger", servicePath: "/api/hostinger" },
  { prefix: "/api/github", entityType: "GitHub", label: "GitHub", servicePath: "/api/github" },
  { prefix: "/api/schedules", entityType: "Schedule", label: "Schedule", servicePath: "/api/schedules" },
  { prefix: "/api/companies", entityType: "Company", label: "Company", servicePath: "/api/companies" },
  { prefix: "/api/employees", entityType: "Employee", label: "Employee", servicePath: "/api/employees" },
];

const APPROVABLE_ENTITIES = new Set(["Product", "ProductCategory", "Blog", "BlogCategory", "SEO", "CmsPage"]);
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const toPlain = (val: unknown): Record<string, unknown> => {
  if (!val || typeof val !== "object") return {};
  const maybeDoc = val as { toObject?: () => Record<string, unknown> };
  return typeof maybeDoc.toObject === "function" ? maybeDoc.toObject() : (val as Record<string, unknown>);
};

const extractRefId = (ref: unknown): string | undefined => {
  if (!ref) return undefined;
  if (typeof ref === "string" || typeof ref === "number") {
    const s = String(ref).trim();
    return s && s !== "[object Object]" ? s : undefined;
  }
  if (typeof ref === "object") {
    const obj = ref as Record<string, unknown>;
    const raw = obj._id ?? obj.id ?? obj.userId;
    if (raw) {
      const s = String(raw).trim();
      return s && s !== "[object Object]" ? s : undefined;
    }
  }
  return undefined;
};

const resolveEntityMeta = (urlPath: string): EntityRouteMeta | undefined => {
  const clean = (urlPath.split("?")[0] || "").toLowerCase();
  if (!clean.startsWith("/api/") || clean.startsWith("/api/notifications") || clean.startsWith("/api/auth")) {
    return undefined;
  }
  return ENTITY_ROUTES.find((r) => clean === r.prefix || clean.startsWith(`${r.prefix}/`));
};

const extractTargetName = (doc: Record<string, unknown>, reqBody: Record<string, unknown>, fallback: string): string => {
  const candidates = [
    doc.productName,
    doc.categoryName,
    doc.blogName,
    doc.pageName,
    doc.page,
    doc.title,
    doc.fullname,
    doc.rolename,
    doc.name,
    reqBody.productName,
    reqBody.categoryName,
    reqBody.blogName,
    reqBody.pageName,
    reqBody.title,
    reqBody.fullname,
    reqBody.rolename,
    reqBody.name,
    doc.id,
  ];
  const hit = candidates.find((v) => typeof v === "string" && v.trim());
  return typeof hit === "string" ? hit.trim() : fallback;
};

const recordAuditNotification = async (params: {
  method: string;
  urlPath: string;
  meta: EntityRouteMeta;
  reqBody: Record<string, unknown>;
  reqParamsId?: string;
  authUser?: Request["user"];
  bearerToken?: string;
  responseBody: unknown;
}): Promise<void> => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return;

  const { method, urlPath, meta, reqBody, reqParamsId, responseBody } = params;
  const respObj = toPlain(responseBody);
  if (respObj.success === false) return;

  const rawData = Array.isArray(respObj.data) ? respObj.data[0] : respObj.data;
  const doc = toPlain(rawData);

  let authUser = params.authUser;
  if (!authUser && params.bearerToken) {
    authUser = verifyToken(params.bearerToken, ENV.JWT_SECRET) ?? undefined;
  }

  let actorId = extractRefId(authUser?.id) || extractRefId(doc.createdBy) || extractRefId(reqBody.createdBy);
  let actorName = "System";
  let actorRole = String(authUser?.role || "").toLowerCase().trim();
  let actorAvatar = "";

  if (actorId && mongoose.isValidObjectId(actorId)) {
    const actorDoc = await User.findById(actorId)
      .select("fullname name image avatar role roleId")
      .populate("roleId", "rolename name")
      .lean();
    if (actorDoc) {
      const a = actorDoc as unknown as Record<string, unknown>;
      const roleObj = toPlain(a.roleId);
      actorName = String(a.fullname || a.name || "User");
      actorRole = String(roleObj.rolename || roleObj.name || a.role || actorRole || "").toLowerCase().trim();
      actorAvatar = String(a.image || a.avatar || "");
    }
  }

  const cleanUrl = (urlPath.split("?")[0] || "").toLowerCase();
  const isBulkDelete = cleanUrl.includes("bulk-delete");
  const isDelete = method === "DELETE" || isBulkDelete;
  const bodyKeys = Object.keys(reqBody).filter((k) => k !== "createdBy");
  const isStatusChange =
    !isDelete &&
    method !== "POST" &&
    ("isActive" in reqBody || "isDeleted" in reqBody || "severity" in reqBody) &&
    bodyKeys.length <= 3;

  const action: "created" | "updated" | "deleted" | "status_changed" = isDelete
    ? "deleted"
    : method === "POST"
      ? "created"
      : isStatusChange
        ? "status_changed"
        : "updated";

  const targetName = isBulkDelete
    ? `${Array.isArray(reqBody.ids) ? reqBody.ids.length : ""} ${meta.label}(s)`.trim()
    : extractTargetName(doc, reqBody, meta.label);

  const entityId = String(doc._id || doc.id || reqParamsId || (Array.isArray(reqBody.ids) ? reqBody.ids.join(",") : "") || "");
  const isVendorActor = actorRole.includes("vendor");
  const docActive = doc.isActive !== undefined ? Boolean(doc.isActive) : reqBody.isActive !== false;
  const isPendingVendorItem =
    isVendorActor &&
    !isDelete &&
    APPROVABLE_ENTITIES.has(meta.entityType) &&
    docActive === false;

  const verb =
    action === "created"
      ? "created"
      : action === "deleted"
        ? "deleted"
        : action === "status_changed"
          ? doc.isDeleted === true
            ? "moved to trash"
            : reqBody.isDeleted === false
              ? "restored"
              : docActive
                ? "activated"
                : "deactivated"
          : "updated";

  const actorObjId = actorId && mongoose.isValidObjectId(actorId) ? new mongoose.Types.ObjectId(actorId) : null;

  await Notification.create({
    actorId: actorObjId,
    actorName,
    actorRole,
    actorAvatar,
    recipientRole: "admin",
    recipientUserId: null,
    action,
    actionText: `${verb} ${meta.label}`,
    entityType: meta.entityType,
    entityId,
    targetName,
    context: isPendingVendorItem ? `${meta.label} • Pending Approval` : `${meta.label} • ${verb.charAt(0).toUpperCase() + verb.slice(1)}`,
    servicePath: meta.servicePath,
    requiresAction: isPendingVendorItem,
    actionStatus: isPendingVendorItem ? "pending" : "none",
    readBy: actorObjId && !isPendingVendorItem && !isVendorActor ? [actorObjId] : [],
  });

  const targetUserIds: string[] = [];
  if (actorId) targetUserIds.push(actorId);
  const targetRoles = new Set<string>(["admin"]);

  // Notify target user / owning role assignee (vendor, hr, manager, accountant, user)
  const ownerId =
    extractRefId(doc.vendorBy) ||
    extractRefId(doc.hrBy) ||
    extractRefId(doc.managerBy) ||
    extractRefId(doc.accountantBy) ||
    (meta.entityType === "User" ? extractRefId(doc._id) : undefined) ||
    extractRefId(doc.createdBy);
  if (ownerId) targetUserIds.push(ownerId);

  if (!isVendorActor && ownerId && ownerId !== actorId && mongoose.isValidObjectId(ownerId)) {
    const ownerRole =
      meta.entityType === "User"
        ? String(doc.role || "vendor").toLowerCase().trim()
        : doc.hrBy
          ? "hr"
          : doc.managerBy
            ? "manager"
            : doc.accountantBy
              ? "accountant"
              : "vendor";
    targetRoles.add(ownerRole);
    await Notification.create({
      actorId: actorObjId,
      actorName,
      actorRole,
      actorAvatar,
      recipientRole: ownerRole,
      recipientUserId: new mongoose.Types.ObjectId(ownerId),
      action,
      actionText: meta.entityType === "User" ? `${verb} ${meta.label}` : `${verb} your ${meta.label}`,
      entityType: meta.entityType,
      entityId,
      targetName,
      context: action === "status_changed" ? `${meta.label} • Status: ${docActive ? "Active" : "Inactive"}` : `${meta.label} • ${verb}`,
      servicePath: meta.servicePath,
      requiresAction: false,
      actionStatus: "none",
    });
  }

  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: meta.entityType,
    action,
    targetUserIds,
    targetRoles: Array.from(targetRoles),
    data: { entityId, targetName, hasNotification: true },
  });
};

/** Records cross-service create, update, delete, and status change notifications after successful mutations. */
export const notificationAuditMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  if (!MUTATION_METHODS.has(req.method) || req.header("x-skip-notification") === "1") {
    next();
    return;
  }

  const meta = resolveEntityMeta(req.originalUrl || req.url || "");
  if (!meta) {
    next();
    return;
  }

  const originalJson = res.json.bind(res);
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : undefined;

  res.json = ((body: unknown) => {
    if (res.statusCode >= 200 && res.statusCode < 400) {
      const reqBodyCopy = req.body && typeof req.body === "object" ? { ...(req.body as Record<string, unknown>) } : {};
      const reqParamsId = typeof req.params?.id === "string" ? req.params.id : undefined;
      void recordAuditNotification({
        method: req.method,
        urlPath: req.originalUrl || req.url || "",
        meta,
        reqBody: reqBodyCopy,
        reqParamsId,
        authUser: req.user,
        bearerToken,
        responseBody: body,
      }).catch((err: unknown) => {
        logger.warn(`[notificationAudit] Failed to record notification: ${err instanceof Error ? err.message : String(err)}`);
      });
    }
    return originalJson(body);
  }) as Response["json"];

  next();
};
