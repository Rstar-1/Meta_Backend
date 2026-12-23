import mongoose from "mongoose";
import { messages } from "../../../../../shared/constants";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Role, User, type UserDocument } from "../../../../../shared/models";
import type { AuthUser } from "../../../../../shared/types/express";
import {
  AppError,
  appendAndFilter,
  baseListFilter,
  bulkFilter,
  cache,
  cursorResult,
  emitRealtimeEvent,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  LIST_TIEBREAKER_SORT,
  mergeObjects,
  pagedResult,
  parseAddress,
  parseSocial,
  readBulkIds,
  readCursor,
  readPagination,
  resolveCursorFilter,
  resolveRole,
  ROLE_POPULATE,
  searchFilter,
  str,
  toBool,
  userWithRole,
  type Filter,
} from "../../../../../shared/utils";
import type { CreateUserBody, UpdateUserBody, UserListQuery } from "./user.types";

const userLookup = (identifier: string): Filter =>
  identifierFilter(identifier, (v) => [{ email: v.toLowerCase() }, { mobile: v }]);

const findUser = async (identifier: string): Promise<UserDocument> => {
  const user = await User.findOne(userLookup(identifier));
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);
  return user;
};

const parseUserConfig = (raw: unknown): Array<{ name: string; value: boolean }> => {
  let source = raw;
  if (typeof source === "string" && source.trim()) {
    try {
      source = JSON.parse(source);
    } catch {
      return [];
    }
  }
  if (Array.isArray(source)) {
    return source
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        const name = str(obj.name ?? obj.key ?? obj.label);
        if (!name) return null;
        return { name, value: toBool(obj.value ?? obj.enabled ?? obj.status) };
      })
      .filter((item): item is { name: string; value: boolean } => Boolean(item));
  }
  if (source && typeof source === "object") {
    return Object.entries(source as Record<string, unknown>)
      .map(([k, v]) => (str(k) ? { name: str(k), value: toBool(v) } : null))
      .filter((item): item is { name: string; value: boolean } => Boolean(item));
  }
  return [];
};

const changeRoleCount = (roleId: unknown, by: 1 | -1) =>
  roleId ? Role.updateOne({ _id: roleId }, { $inc: { count: by } }).catch(() => {}) : Promise.resolve();

const emitUserRealtime = (action: string, data: Record<string, unknown> = {}): void => {
  void emitRealtimeEvent({
    event: "realtime:update",
    entityType: "User",
    action,
    broadcastAll: true,
    data,
  });
};

const isPrivilegedRole = (roleName: string, permissions: readonly unknown[] = []): boolean => {
  const r = roleName.toLowerCase().trim();
  return Boolean(
    r === "admin" ||
      r === "dev_admin" ||
      r === "devadmin" ||
      r === "dev admin" ||
      r.includes("admin") ||
      (Array.isArray(permissions) && (permissions.includes("Full_Access") || permissions.includes("*")))
  );
};

export const createUser = async (data: CreateUserBody) => {
  const fullname = str(data.fullname || data.fullName || data.name || data.username || data.userName);
  const emailInput = data.email || data.userEmail || data.emailId;
  const mobileInput = data.mobile || data.phone || data.phoneNumber || data.contact;
  const email = emailInput ? str(emailInput).toLowerCase() : undefined;
  const mobile = mobileInput ? str(mobileInput) : undefined;
  const password = str(data.password || data.pass);

  if (!fullname) throw AppError.badRequest("Full name is required");
  if (!email && !mobile) throw AppError.badRequest("Email or mobile is required");
  if (!password) throw AppError.badRequest("Password is required");

  const queryOr: Array<{ email: string } | { mobile: string }> = [];
  if (email) queryOr.push({ email });
  if (mobile) queryOr.push({ mobile });

  const [existing, roleDoc] = await Promise.all([
    queryOr.length > 0 ? User.exists({ $or: queryOr, isDeleted: false }) : Promise.resolve(null),
    resolveRole(data),
  ]);
  if (existing) {
    throw AppError.conflict("User already exists with this email or mobile");
  }

  const validRoleId = roleDoc?._id && isObjectId(roleDoc._id.toString()) ? roleDoc._id : undefined;
  const assignedRoleName = String(roleDoc?.rolename || roleDoc?.name || data.role || data.rolename || "customer")
    .toLowerCase()
    .trim();
  const isUserRole = assignedRoleName === "user" || assignedRoleName === "customer";
  const raw = data as Record<string, unknown>;
  const rawClientKey = str(data.clientKey || data.client_key || raw.clientkey || raw.vendorMobile);
  const clientKeyToStore = isUserRole && rawClientKey ? rawClientKey : null;

  const user = await User.create({
    ...(str(data.id) ? { id: str(data.id) } : {}),
    fullname,
    email: email || undefined,
    mobile: mobile || undefined,
    password,
    roleId: validRoleId,
    role: roleDoc?.rolename || "customer",
    clientKey: clientKeyToStore,
    isActive: data.isActive !== undefined ? toBool(data.isActive) : true,
    isOtpVerified: data.isOtpVerified !== undefined ? toBool(data.isOtpVerified) : true,
    image: data.image ?? "",
    alternatelogo: data.alternatelogo ?? "",
    config: parseUserConfig(data.config),
    address: parseAddress(data.address),
    social: parseSocial(data.social),
    documents: data.documents ?? null,
  });

  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");
  void changeRoleCount(roleDoc?._id, 1);
  eventBus.publish(DOMAIN_EVENTS.USER_CREATED, { entityId: user.id, metadata: { role: user.role } });
  emitUserRealtime("created", { id: user.id, _id: String(user._id), role: user.role });

  return userWithRole(user, roleDoc);
};

const buildMobileVariants = (rawMobile: string): string[] => {
  const clean = rawMobile.trim();
  if (!clean) return [];
  const digits = clean.replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
  return Array.from(
    new Set([clean, digits, last10, last10 ? `+91${last10}` : "", last10 ? `91${last10}` : ""].filter(Boolean))
  );
};

const sanitizePublicUser = <T extends Record<string, unknown>>(rawUser: T): T => {
  const out = { ...rawUser } as Record<string, unknown>;
  delete out.password;
  delete out.documents;
  delete out.loginAttempts;
  if (Array.isArray(out.social)) {
    out.social = out.social.map((entry) => {
      if (!entry || typeof entry !== "object") return entry;
      const cleanEntry = { ...(entry as Record<string, unknown>) };
      delete cleanEntry.accessToken;
      delete cleanEntry.refreshToken;
      return cleanEntry;
    });
  }
  return out as T;
};

export const getUsers = async (query: UserListQuery = {}, authUser?: AuthUser) =>
  cache.wrap(
    "users",
    {
      ...query,
      authId: authUser?.id || "",
      authRole: authUser?.role || "",
    } as Record<string, unknown>,
    async () => {
      const isWebsitePublic = toBool(query.website) && !authUser;
      const filter: Filter = {
        ...baseListFilter(isWebsitePublic ? { isDeleted: false, isActive: true } : query),
        ...searchFilter(query.search, ["id", "fullname", "email", "mobile", "clientKey"]),
      };

      const jwtIsAdmin =
        !query.userId &&
        !query.createdBy &&
        isPrivilegedRole(String(authUser?.role || ""), authUser?.permissions || []);

      const requestingUserId = jwtIsAdmin ? undefined : authUser?.id || query.userId || query.createdBy;
      type RequestingUserDoc = {
        _id?: unknown;
        id?: string;
        mobile?: string | null;
        role?: string | null;
        roleId?: { rolename?: string; name?: string; permissions?: string[] } | null;
      };
      let requestingUserDoc: RequestingUserDoc | null = null;
      if (requestingUserId) {
        if (isObjectId(requestingUserId)) {
          requestingUserDoc = await User.findById(requestingUserId)
            .populate("roleId")
            .lean<RequestingUserDoc>();
        } else {
          requestingUserDoc = await User.findOne({
            $or: [
              { id: requestingUserId },
              { email: String(requestingUserId).toLowerCase() },
              { mobile: requestingUserId },
            ],
          })
            .populate("roleId")
            .lean<RequestingUserDoc>();
        }
      }

      const requesterRole = String(
        requestingUserDoc?.roleId?.rolename ||
          requestingUserDoc?.roleId?.name ||
          requestingUserDoc?.role ||
          authUser?.role ||
          ""
      )
        .toLowerCase()
        .trim();

      const permissions = requestingUserDoc?.roleId?.permissions || authUser?.permissions || [];
      const isAdmin = jwtIsAdmin || isPrivilegedRole(requesterRole, permissions);

      const isVendor =
        !isWebsitePublic &&
        !isAdmin &&
        (requesterRole === "vendor" ||
          requesterRole.includes("vendor") ||
          Boolean(query.vendorMobile) ||
          Boolean(query.clientKey));

      let vendorScopeFilter: Filter | null = null;

      if (isVendor) {
        const vendorMobile = String(
          requestingUserDoc?.mobile || query.vendorMobile || query.clientKey || ""
        ).trim();
        const vendorObjId = requestingUserDoc?._id
          ? requestingUserDoc._id
          : authUser?.id && isObjectId(authUser.id)
            ? new mongoose.Types.ObjectId(authUser.id)
            : null;
        const vendorCustomId = requestingUserDoc?.id || authUser?.userId || "";

        const mobileVariants = Array.from(
          new Set([
            ...buildMobileVariants(vendorMobile),
            ...(query.vendorMobile ? [String(query.vendorMobile).trim()] : []),
            ...(query.clientKey ? [String(query.clientKey).trim()] : []),
          ].filter(Boolean))
        );

        const vendorOrConditions: Filter[] = [];

        if (vendorObjId) vendorOrConditions.push({ _id: vendorObjId });
        if (vendorCustomId) vendorOrConditions.push({ id: vendorCustomId });
        if (vendorMobile) vendorOrConditions.push({ mobile: vendorMobile });
        if (mobileVariants.length > 0) vendorOrConditions.push({ clientKey: { $in: mobileVariants } });
        if (vendorCustomId) vendorOrConditions.push({ clientKey: vendorCustomId });
        if (vendorObjId) vendorOrConditions.push({ clientKey: vendorObjId.toString() });

        vendorScopeFilter = { $or: vendorOrConditions };

        appendAndFilter(filter, vendorScopeFilter);
      } else {
        const rawMobile = str(query.mobile || query.vendorMobile);
        if (rawMobile) {
          filter.mobile = { $in: buildMobileVariants(rawMobile) };
        }
        const rawEmail = str(query.email).toLowerCase();
        if (rawEmail) {
          filter.email = rawEmail;
        }
        const roleTerm = str(query.roleId || query.role || query.rolename);
        if (roleTerm && roleTerm !== "all") {
          const roleDoc = isObjectId(roleTerm)
            ? { _id: new mongoose.Types.ObjectId(roleTerm) }
            : await Role.findOne({ $or: [{ rolename: exactCi(roleTerm) }, { id: roleTerm }] })
                .select("_id")
                .lean();
          filter.roleId = roleDoc?._id ?? new mongoose.Types.ObjectId();
        }
      }

      const selectFields = isWebsitePublic ? "-documents -loginAttempts" : "";
      const cursor = readCursor(query.lastId);
      const paging = readPagination(query, 20, true);
      if (cursor.enabled) {
        const cursorClause = await resolveCursorFilter(User, cursor, -1);
        appendAndFilter(filter, cursorClause);
        const q = User.find(filter).populate("roleId", ROLE_POPULATE);
        if (selectFields) q.select(selectFields);
        const rawUsers = await q.sort(LIST_TIEBREAKER_SORT).limit(paging.limit + 1).lean();
        const finalUsers = isWebsitePublic
          ? (rawUsers as Array<Record<string, unknown>>).map(sanitizePublicUser)
          : rawUsers;
        return cursorResult("users", finalUsers, paging.limit);
      }

      const listQuery = User.find(filter)
        .populate("roleId", ROLE_POPULATE)
        .sort(LIST_TIEBREAKER_SORT);
      if (selectFields) listQuery.select(selectFields);

      const countPipeline = [
        ...(vendorScopeFilter ? [{ $match: vendorScopeFilter }] : []),
        {
          $group: {
            _id: { isDeleted: "$isDeleted", isActive: "$isActive" },
            count: { $sum: 1 },
          },
        },
      ];

      const [rawUsers, countedTotal, groupedCounts] = await Promise.all([
        (paging.isPaginated ? listQuery.skip(paging.skip).limit(paging.limit) : listQuery).lean(),
        paging.isPaginated ? User.countDocuments(filter) : Promise.resolve(-1),
        isWebsitePublic
          ? Promise.resolve([])
          : User.aggregate<{ _id: { isDeleted?: boolean; isActive?: boolean }; count: number }>(countPipeline),
      ]);

      const users = isWebsitePublic
        ? (rawUsers as Array<Record<string, unknown>>).map(sanitizePublicUser)
        : rawUsers;

      let active = 0;
      let inactive = 0;
      let trash = 0;
      for (const row of groupedCounts) {
        if (row._id?.isDeleted) trash += row.count;
        else if (row._id?.isActive) active += row.count;
        else inactive += row.count;
      }

      const total = countedTotal >= 0 ? countedTotal : users.length;
      const result = pagedResult("users", users, total, paging) as Record<string, unknown>;
      result.counts = { all: active + inactive, active, inactive, trash };
      return result;
    },
    60
  );

export const getUserById = async (identifier: string, isWebsitePublic = false) => {
  const filter = isWebsitePublic
    ? { ...userLookup(identifier), isDeleted: false, isActive: true }
    : userLookup(identifier);
  const query = User.findOne(filter).populate("roleId", ROLE_POPULATE);
  if (isWebsitePublic) {
    query.select("-documents -loginAttempts");
    const doc = await query.lean();
    if (!doc) throw AppError.notFound(messages.USER_NOT_FOUND);
    return sanitizePublicUser(doc as unknown as Record<string, unknown>);
  }
  const user = await query;
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);
  return user;
};

export const updateUser = async (identifier: string, data: UpdateUserBody) => {
  const user = await findUser(identifier);

  if (str(data.fullname)) user.fullname = str(data.fullname);
  if (str(data.email)) user.email = str(data.email).toLowerCase();
  if (str(data.mobile)) user.mobile = str(data.mobile);
  if (data.image !== undefined) user.image = data.image;
  if (data.alternatelogo !== undefined) user.alternatelogo = data.alternatelogo;
  if (data.config !== undefined) user.set("config", parseUserConfig(data.config));
  if (data.password) user.password = data.password;
  if (data.address !== undefined) user.set("address", parseAddress(data.address));
  if (data.social !== undefined) user.set("social", parseSocial(data.social));

  if (data.documents !== undefined) {
    const current: unknown = user.get("documents");
    const merged =
      data.documents && current && typeof current === "object"
        ? mergeObjects(current as Record<string, unknown>, data.documents)
        : data.documents;
    user.set("documents", merged);
  }

  if (data.roleId || data.rolename || data.role) {
    const roleDoc = await resolveRole(data);
    if (!roleDoc._id.equals(user.roleId)) {
      void changeRoleCount(user.roleId, -1);
      user.roleId = roleDoc._id;
      user.role = roleDoc.rolename || user.role;
      void changeRoleCount(roleDoc._id, 1);
    }
  }

  if (data.isActive !== undefined) user.isActive = toBool(data.isActive);
  if (data.isOtpVerified !== undefined) user.isOtpVerified = toBool(data.isOtpVerified);
  if (data.clientKey !== undefined) {
    const assignedRole = String(
      user.role || (user.roleId as { rolename?: string } | null)?.rolename || ""
    )
      .toLowerCase()
      .trim();
    const isUserRole = assignedRole === "user" || assignedRole === "customer";
    user.set("clientKey", isUserRole && data.clientKey ? str(data.clientKey) : null);
  }
  if (data.isDeleted !== undefined) {
    const willDelete = toBool(data.isDeleted);
    if (willDelete !== user.isDeleted) void changeRoleCount(user.roleId, willDelete ? -1 : 1);
    user.isDeleted = willDelete;
  }

  await user.save();
  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");
  eventBus.publish(DOMAIN_EVENTS.USER_UPDATED, { entityId: user.id });
  emitUserRealtime("updated", { id: user.id, _id: String(user._id), role: user.role, isDeleted: user.isDeleted });
  return user.populate("roleId", ROLE_POPULATE);
};

export const deleteUser = async (identifier: string) => {
  const user = await findUser(identifier);

  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");
  if (user.isDeleted) {
    await User.deleteOne({ _id: user._id });
    eventBus.publish(DOMAIN_EVENTS.USER_DELETED, { entityId: user.id, metadata: { permanent: true } });
    emitUserRealtime("deleted", { id: user.id, _id: String(user._id), permanent: true });
    return { deleted: true, message: "User permanently deleted" };
  }

  user.isDeleted = true;
  await user.save();
  void changeRoleCount(user.roleId, -1);
  eventBus.publish(DOMAIN_EVENTS.USER_DELETED, { entityId: user.id, metadata: { permanent: false } });
  emitUserRealtime("deleted", { id: user.id, _id: String(user._id), permanent: false });
  return { deleted: true, message: "User deleted successfully" };
};

export const bulkDeleteUsers = async (body: unknown) => {
  const ids = readBulkIds(body, "userIds");
  const users = await User.find(bulkFilter(ids.concat(ids.map((i) => i.toLowerCase())), ["email", "mobile"]));
  if (users.length === 0) throw AppError.notFound(messages.USER_NOT_FOUND);

  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");

  const active = users.filter((u) => !u.isDeleted);
  active.forEach((u) => { void changeRoleCount(u.roleId, -1); });

  if (isPermanent(body)) {
    await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    emitUserRealtime("deleted", { count: users.length, permanent: true });
    return { deleted: true, totalCount: users.length, message: `${users.length} user(s) permanently deleted` };
  }

  const hardIds = users.filter((u) => u.isDeleted).map((u) => u._id);
  const softIds = active.map((u) => u._id);
  await Promise.all([
    hardIds.length ? User.deleteMany({ _id: { $in: hardIds } }) : Promise.resolve(),
    softIds.length ? User.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } }) : Promise.resolve(),
  ]);

  emitUserRealtime("deleted", { count: users.length, permanent: false });
  return {
    deleted: true,
    totalCount: users.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${users.length} user(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};
