import mongoose from "mongoose";
import { roles } from "../constants";
import { Role, type RoleDocument } from "../models/Role.model";
import { User, type UserDocument } from "../models/User.model";
import { isObjectId, str, type Filter } from "./helpers";

export const PUBLIC_SIGNUP_ROLES: readonly string[] = [
  roles.ADMIN,
  roles.MANAGER,
  roles.ACCOUNTANT,
  roles.VENDOR,
  roles.CUSTOMER,
  "user",
  roles.DEV_ADMIN,
];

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

export const getCreatorOrAdminFilter = async (
  userIdOrIdentifier?: unknown
): Promise<Filter | null> => {
  if (!userIdOrIdentifier) return null;
  const userObjectId = await resolveUserObjectId(userIdOrIdentifier);
  if (!userObjectId) return null;

  const requestingUser = await User.findById(userObjectId).populate("roleId").lean();
  if (requestingUser) {
    const roleDoc = requestingUser.roleId as { rolename?: string; name?: string; permissions?: string[] } | null;
    const roleName = String(roleDoc?.rolename || roleDoc?.name || requestingUser.role || "")
      .toLowerCase()
      .trim();
    const permissions = roleDoc?.permissions || [];
    if (
      roleName === "admin" ||
      roleName === "dev_admin" ||
      roleName === "devadmin" ||
      roleName === "dev admin" ||
      roleName.includes("admin") ||
      (Array.isArray(permissions) && (permissions.includes("Full_Access") || permissions.includes("*")))
    ) {
      return null;
    }
  }

  const adminRoles = await Role.find({
    $or: [
      { rolename: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { name: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { permissions: { $in: ["Full_Access", "*"] } },
    ],
  })
    .select("_id")
    .lean();
  const adminRoleIds = adminRoles.map((r) => r._id);

  const adminUsers = await User.find({
    $or: [
      { role: { $in: ["admin", "dev_admin", "devadmin", "dev admin", "administrator"] } },
      { roleId: { $in: adminRoleIds } },
    ],
  })
    .select("_id")
    .lean();

  const userObjId = new mongoose.Types.ObjectId(userObjectId);
  const adminObjectIds: mongoose.Types.ObjectId[] = adminUsers
    .map((u) => u._id)
    .filter((id) => mongoose.Types.ObjectId.isValid(String(id)))
    .map((id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id))));

  return {
    $or: [
      { vendorBy: userObjId },
      { createdBy: userObjId },
      {
        createdBy: { $in: [...adminObjectIds, null] },
        vendorBy: { $in: [null, undefined] },
      },
      {
        createdBy: { $exists: false },
        vendorBy: { $in: [null, undefined] },
      },
    ],
  };
};

export const getVendorStrictFilter = async (
  vendorMobileOrId?: unknown
): Promise<Filter | null> => {
  if (!vendorMobileOrId) return null;
  const userObjectId = await resolveUserObjectId(vendorMobileOrId);
  if (!userObjectId) {
    return { _id: new mongoose.Types.ObjectId() };
  }
  const userObjId = new mongoose.Types.ObjectId(userObjectId);
  return {
    $or: [{ vendorBy: userObjId }, { createdBy: userObjId }],
  };
};
