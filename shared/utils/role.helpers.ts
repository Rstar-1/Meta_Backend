import mongoose from "mongoose";
import { roles } from "../constants";
import { Role, type RoleDocument } from "../models/Role.model";
import { User, type UserDocument } from "../models/User.model";
import { isObjectId, str, type Filter } from "./helpers";

export interface RoleSelector {
  roleId?: string;
  rolename?: string;
  role?: string;
}

export const resolveRole = async (
  { roleId, rolename, role }: RoleSelector,
  _allowedNames?: readonly string[]
): Promise<RoleDocument> => {
  let roleDoc: RoleDocument | null = null;

  if (roleId && isObjectId(roleId)) {
    roleDoc = await Role.findOne({ _id: roleId, isDeleted: false });
  }
  if (!roleDoc) {
    const name = str(rolename || role).toLowerCase();
    if (name) {
      roleDoc = await Role.findOne({
        $or: [{ rolename: name }, { name }],
        isDeleted: false,
      });
      if (!roleDoc && (name === "user" || name === "customer")) {
        roleDoc = await Role.create({
          rolename: name,
          name: name.charAt(0).toUpperCase() + name.slice(1),
          permissions: ["Full_Access", "*", "dashboard", "view_dashboard"],
          pages: ["Full_Access", "Dashboard"],
          isActive: true,
          isDeleted: false,
        });
      }
    }
  }
  if (!roleDoc) {
    roleDoc = await Role.findOne({ rolename: roles.CUSTOMER, isDeleted: false });
  }
  if (!roleDoc) {
    roleDoc = await Role.create({
      rolename: str(rolename || role).toLowerCase() || roles.CUSTOMER,
      name: str(rolename || role).toLowerCase() || roles.CUSTOMER,
      permissions: ["Full_Access", "*", "dashboard", "view_dashboard"],
      pages: ["Full_Access", "Dashboard"],
      isActive: true,
      isDeleted: false,
    });
  }
  return roleDoc;
};

export interface RoleSummary {
  role: string;
  rolename: string;
  permissions: string[];
  pages: string[];
}

export const roleSummary = (roleDoc: RoleDocument | null): RoleSummary => {
  const name = roleDoc?.rolename ?? roles.CUSTOMER;
  return {
    role: name.toLowerCase(),
    rolename: name,
    permissions: roleDoc?.permissions ?? [],
    pages: roleDoc?.pages ?? [],
  };
};

export const userWithRole = (user: UserDocument, roleDoc: RoleDocument | null) => ({
  ...(user.toJSON() as Record<string, unknown>),
  ...roleSummary(roleDoc),
});

export const ROLE_POPULATE = "id rolename permissions pages";
export const CREATOR_POPULATE = "id fullname email mobile image role";

const resolveAssignedField = async (
  data: object | null | undefined,
  keys: readonly string[]
): Promise<mongoose.Types.ObjectId | null | undefined> => {
  if (!data || typeof data !== "object") return undefined;
  const obj = data as Record<string, unknown>;
  const matchedKey = keys.find((k) => obj[k] !== undefined);
  if (!matchedKey) return undefined;
  const raw = obj[matchedKey];
  if (!raw) return null;
  const resolved = await resolveUserObjectId(raw);
  return resolved ? new mongoose.Types.ObjectId(resolved) : null;
};

export const resolveVendorField = (data?: object | null) => resolveAssignedField(data, ["vendorBy", "VendorBy"]);
export const resolveHrField = (data?: object | null) => resolveAssignedField(data, ["hrBy", "HrBy"]);
export const resolveManagerField = (data?: object | null) => resolveAssignedField(data, ["managerBy", "ManagerBy"]);
export const resolveAccountantField = (data?: object | null) => resolveAssignedField(data, ["accountantBy", "AccountantBy"]);

/** Builds a Mongo filter scoping records to an assigned vendor or creator when `vendorBy`/`vendorId`/`vendor` is provided. */
export const resolveVendorScopeFilter = async (
  query: { vendorBy?: unknown; vendorId?: unknown; vendor?: unknown }
): Promise<Filter | null> => {
  const raw = str(query.vendorBy || query.vendorId || query.vendor);
  if (!raw || raw.toLowerCase() === "all") return null;
  const oid = await resolveUserObjectId(raw);
  if (!oid) return { _id: { $in: [] } };
  const objectId = new mongoose.Types.ObjectId(oid);
  return { $or: [{ vendorBy: objectId }, { vendorBy: null, createdBy: objectId }] };
};

/** Merges an optional `$or` scope filter into an existing Mongoose filter without overwriting search `$or`. */
export const mergeScopeFilter = (filter: Filter, scope: Filter | null): void => {
  if (!scope) return;
  if (Array.isArray(filter.$and)) {
    (filter.$and as Filter[]).push(scope);
  } else if (filter.$or && scope.$or) {
    const searchOr = filter.$or;
    delete filter.$or;
    filter.$and = [{ $or: searchOr }, scope];
  } else {
    Object.assign(filter, scope);
  }
};

export const resolveUserObjectId = async (identifier: unknown): Promise<string | undefined> => {
  if (!identifier) return undefined;
  let strId = "";
  if (typeof identifier === "object" && identifier !== null) {
    strId = String(
      (identifier as Record<string, unknown>)._id ||
        (identifier as Record<string, unknown>).value ||
        (identifier as Record<string, unknown>).id ||
        (identifier as Record<string, unknown>).userId ||
        ""
    ).trim();
  } else {
    strId = String(identifier).trim();
  }
  if (!strId || strId === "[object Object]") return undefined;
  if (/^[a-f\d]{24}$/i.test(strId)) return strId;
  try {
    const u = await User.findOne({
      $or: [{ id: strId }, { email: strId.toLowerCase() }, { mobile: strId }] as Filter[],
    })
      .select("_id")
      .lean();
    return u?._id ? String(u._id) : undefined;
  } catch {
    return undefined;
  }
};
