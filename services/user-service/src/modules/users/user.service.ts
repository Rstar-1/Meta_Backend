import mongoose from "mongoose";
import { messages } from "../../../../../shared/constants";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { Role, User, type UserDocument } from "../../../../../shared/models";
import type { AuthUser } from "../../../../../shared/types/express";
import {
  AppError,
  baseListFilter,
  bulkFilter,
  cache,
  exactCi,
  identifierFilter,
  isObjectId,
  isPermanent,
  mergeObjects,
  pagedResult,
  parseAddress,
  parseSocial,
  readBulkIds,
  readPagination,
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

const changeRoleCount = (roleId: unknown, by: 1 | -1) =>
  roleId ? Role.updateOne({ _id: roleId }, { $inc: { count: by } }) : Promise.resolve();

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

  if (queryOr.length > 0) {
    const existing = await User.findOne({ $or: queryOr, isDeleted: false });
    if (existing) {
      throw AppError.conflict("User already exists with this email or mobile");
    }
  }

  const roleDoc = await resolveRole(data);
  const validRoleId = roleDoc?._id && isObjectId(roleDoc._id.toString()) ? roleDoc._id : undefined;
  const assignedRoleName = String(roleDoc?.rolename || roleDoc?.name || data.role || data.rolename || "customer")
    .toLowerCase()
    .trim();
  const isUserRole = assignedRoleName === "user" || assignedRoleName === "customer";
  const rawClientKey = str(data.clientKey || data.client_key);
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
    address: parseAddress(data.address),
    social: parseSocial(data.social),
    documents: data.documents ?? null,
  });

  await changeRoleCount(roleDoc?._id, 1);
  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");
  eventBus.publish(DOMAIN_EVENTS.USER_CREATED, { entityId: user.id, metadata: { role: user.role } });

  return userWithRole(user, roleDoc);
};

export const getUsers = async (query: UserListQuery = {}, authUser?: AuthUser) => {
  const cacheKeyObj = {
    ...query,
    _authUserId: authUser?.id,
    _authUserRole: authUser?.role,
  };

  return cache.wrap(
    "users",
    cacheKeyObj as Record<string, unknown>,
    async () => {
      const filter: Filter = {
        ...baseListFilter(query),
        ...searchFilter(query.search, ["id", "fullname", "email", "mobile", "clientKey"]),
      };

      const requestingUserId = authUser?.id || query.userId || query.createdBy;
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
      const isAdmin = Boolean(
        requesterRole === "admin" ||
          requesterRole === "dev_admin" ||
          requesterRole === "devadmin" ||
          requesterRole === "dev admin" ||
          requesterRole.includes("admin") ||
          (Array.isArray(permissions) &&
            (permissions.includes("Full_Access") || permissions.includes("*")))
      );

      const isVendor =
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

        const cleanMobile = vendorMobile.replace(/\D/g, "");
        const last10 = cleanMobile.length >= 10 ? cleanMobile.slice(-10) : cleanMobile;
        const mobileVariants = Array.from(
          new Set(
            [
              vendorMobile,
              cleanMobile,
              last10,
              `+91${last10}`,
              `91${last10}`,
              query.vendorMobile,
              query.clientKey,
            ].filter(Boolean)
          )
        ) as string[];

        const vendorOrConditions: Filter[] = [];

        if (vendorObjId) vendorOrConditions.push({ _id: vendorObjId });
        if (vendorCustomId) vendorOrConditions.push({ id: vendorCustomId });
        if (vendorMobile) vendorOrConditions.push({ mobile: vendorMobile });
        if (mobileVariants.length > 0) vendorOrConditions.push({ clientKey: { $in: mobileVariants } });
        if (vendorCustomId) vendorOrConditions.push({ clientKey: vendorCustomId });
        if (vendorObjId) vendorOrConditions.push({ clientKey: vendorObjId.toString() });

        vendorScopeFilter = { $or: vendorOrConditions };

        if (filter.$or) {
          const searchOr = filter.$or;
          delete filter.$or;
          filter.$and = [{ $or: searchOr }, vendorScopeFilter];
        } else {
          Object.assign(filter, vendorScopeFilter);
        }
      } else {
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

      const paging = readPagination(query, 20, true);

      const activeFilter: Filter = {
        isDeleted: false,
        isActive: true,
        ...(vendorScopeFilter ? vendorScopeFilter : {}),
      };
      const inactiveFilter: Filter = {
        isDeleted: false,
        isActive: false,
        ...(vendorScopeFilter ? vendorScopeFilter : {}),
      };
      const trashFilter: Filter = {
        isDeleted: true,
        ...(vendorScopeFilter ? vendorScopeFilter : {}),
      };

      const [users, total, active, inactive, trash] = await Promise.all([
        User.find(filter)
          .populate("roleId", ROLE_POPULATE)
          .sort({ createdAt: -1 })
          .skip(paging.skip)
          .limit(paging.limit)
          .lean(),
        User.countDocuments(filter),
        User.countDocuments(activeFilter),
        User.countDocuments(inactiveFilter),
        User.countDocuments(trashFilter),
      ]);

      const result = pagedResult("users", users, total, paging) as Record<string, unknown>;
      result.counts = { all: active + inactive, active, inactive, trash };
      return result;
    },
    30
  );
};

export const getUserById = async (identifier: string) => {
  const user = await User.findOne(userLookup(identifier)).populate("roleId", ROLE_POPULATE);
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);
  return user;
};

export const updateUser = async (identifier: string, data: UpdateUserBody) => {
  const user = await findUser(identifier);

  if (str(data.fullname)) user.fullname = str(data.fullname);
  if (str(data.email)) user.email = str(data.email).toLowerCase();
  if (str(data.mobile)) user.mobile = str(data.mobile);
  if (data.image !== undefined) user.image = data.image;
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
      await changeRoleCount(user.roleId, -1);
      user.roleId = roleDoc._id;
      await changeRoleCount(roleDoc._id, 1);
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
    if (willDelete !== user.isDeleted) await changeRoleCount(user.roleId, willDelete ? -1 : 1);
    user.isDeleted = willDelete;
  }

  await user.save();
  cache.invalidate("users");
  cache.invalidate("roles");
  cache.invalidate("roles_counts");
  eventBus.publish(DOMAIN_EVENTS.USER_UPDATED, { entityId: user.id });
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
    return { deleted: true, message: "User permanently deleted" };
  }

  user.isDeleted = true;
  await user.save();
  await changeRoleCount(user.roleId, -1);
  eventBus.publish(DOMAIN_EVENTS.USER_DELETED, { entityId: user.id, metadata: { permanent: false } });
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
  await Promise.all(active.map((u) => changeRoleCount(u.roleId, -1)));

  if (isPermanent(body)) {
    await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
    return { deleted: true, totalCount: users.length, message: `${users.length} user(s) permanently deleted` };
  }

  const hardIds = users.filter((u) => u.isDeleted).map((u) => u._id);
  const softIds = active.map((u) => u._id);
  if (hardIds.length) await User.deleteMany({ _id: { $in: hardIds } });
  if (softIds.length) await User.updateMany({ _id: { $in: softIds } }, { $set: { isDeleted: true } });

  return {
    deleted: true,
    totalCount: users.length,
    softDeletedCount: softIds.length,
    permanentlyDeletedCount: hardIds.length,
    message: `${users.length} user(s) processed (${softIds.length} moved to trash, ${hardIds.length} permanently deleted)`,
  };
};
