import mongoose from "mongoose";
import { Role } from "../models/Role.model";
import { logger } from "../utils/logger";

export interface RoleSeedItem {
  _id: string;
  id: string;
  rolename: string;
  name: string;
  permissions: string[];
  pages: string[];
  count: number;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_ROLES: readonly RoleSeedItem[] = [
  {
    _id: "6b13c083afde9a32cc6c1c43",
    id: "ROLE-001",
    rolename: "admin",
    name: "admin",
    permissions: ["Full_Access"],
    pages: ["Full_Access"],
    count: 1,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-05T07:42:59.428Z",
    updatedAt: "2026-12-11T10:25:36.053Z",
  },
  {
    _id: "6b143a24afde9a32cc6c1c44",
    id: "ROLE-002",
    rolename: "vendor",
    name: "vendor",
    permissions: [
      "view_dashboard",
      "view_profile",
      "view_domain",
      "view_location",
      "edit_location",
      "trash_location",
      "view_scheduler",
      "edit_scheduler",
      "trash_scheduler",
      "view_product_categories",
      "edit_product_categories",
      "trash_product_categories",
      "view_blog_categories",
      "edit_blog_categories",
      "trash_blog_categories",
      "view_products",
      "edit_products",
      "trash_products",
      "view_blogs",
      "edit_blogs",
      "trash_blogs",
      "view_seo",
      "edit_seo",
      "trash_seo",
      "view_leads",
      "edit_leads",
      "trash_leads",
      "view_systemuser",
      "edit_systemuser",
      "trash_systemuser",
    ],
    pages: [
      "Dashboard",
      "Profile",
      "Domain",
      "Location",
      "Scheduler",
      "Products Category",
      "Blogs Category",
      "Products",
      "Blogs",
      "SEO",
      "Leads",
      "System Users",
    ],
    count: 2,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-05T16:21:56.780Z",
    updatedAt: "2026-12-11T10:25:36.098Z",
  },
  {
    _id: "6b143a2eafde9a32cc6c1c45",
    id: "ROLE-003",
    rolename: "manager",
    name: "manager",
    permissions: [
      "view_dashboard",
      "view_profile",
      "view_domain",
      "view_location",
      "edit_location",
      "trash_location",
      "view_scheduler",
      "edit_scheduler",
      "trash_scheduler",
      "view_whatsapp",
      "edit_whatsapp",
      "trash_whatsapp",
      "view_gmail",
      "edit_gmail",
      "trash_gmail",
      "view_sms",
      "edit_sms",
      "trash_sms",
      "view_youtube",
      "edit_youtube",
      "trash_youtube",
      "view_facebook",
      "edit_facebook",
      "trash_facebook",
      "view_instagram",
      "edit_instagram",
      "trash_instagram",
      "view_systemuser",
      "edit_systemuser",
      "trash_systemuser",
    ],
    pages: [
      "Dashboard",
      "Profile",
      "Domain",
      "Location",
      "Scheduler",
      "Whatsapp",
      "Gmail",
      "SMS",
      "YouTube",
      "Facebook",
      "Instagram",
      "System Users",
    ],
    count: 1,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-05T16:22:07.006Z",
    updatedAt: "2026-12-11T10:25:36.132Z",
  },
  {
    _id: "6b143a5bafde9a32cc6c1c46",
    id: "ROLE-004",
    rolename: "hr",
    name: "hr",
    permissions: [
      "view_dashboard",
      "view_profile",
      "view_domain",
      "view_location",
      "edit_location",
      "trash_location",
      "view_scheduler",
      "edit_scheduler",
      "trash_scheduler",
      "view_comapny",
      "edit_comapny",
      "trash_comapny",
      "view_recruitment",
      "edit_recruitment",
      "trash_recruitment",
      "view_systemuser",
      "edit_systemuser",
      "trash_systemuser",
    ],
    pages: [
      "Dashboard",
      "Profile",
      "Domain",
      "Location",
      "Scheduler",
      "Company",
      "Recruitment",
      "System Users",
    ],
    count: 2,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-05T16:22:51.559Z",
    updatedAt: "2026-12-11T10:25:36.160Z",
  },
  {
    _id: "6b150d2641220787656799f5",
    id: "ROLE-005",
    rolename: "accountant",
    name: "accountant",
    permissions: [
      "view_dashboard",
      "view_profile",
      "view_domain",
      "view_location",
      "edit_location",
      "trash_location",
      "view_statement",
      "edit_statement",
      "trash_statement",
      "view_comapny",
      "edit_comapny",
      "trash_comapny",
      "view_recruitment",
      "edit_recruitment",
      "trash_recruitment",
      "view_systemuser",
      "edit_systemuser",
      "trash_systemuser",
    ],
    pages: [
      "Dashboard",
      "Profile",
      "Domain",
      "Location",
      "Statement",
      "Company",
      "Recruitment",
      "System Users",
    ],
    count: 1,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-06T07:22:14.547Z",
    updatedAt: "2026-12-11T10:25:36.213Z",
  },
  {
    _id: "6b150d2d41220787656799f6",
    id: "ROLE-006",
    rolename: "customer",
    name: "customer",
    permissions: ["view_dashboard", "view_profile"],
    pages: ["Dashboard", "Profile"],
    count: 0,
    isActive: true,
    isDeleted: false,
    createdAt: "2026-12-06T07:22:21.191Z",
    updatedAt: "2026-12-11T10:25:36.257Z",
  },
];

/** Seeds default roles only when the roles collection is empty. */
export const seedInitialRoles = async (): Promise<void> => {
  try {
    const coll = Role.collection;
    const indexes = await coll.indexes();
    if (indexes.some((idx) => idx.name === "name_1")) {
      await coll.dropIndex("name_1").catch(() => {});
    }
  } catch {
    /* ignore index drop errors */
  }

  const existingCount = await Role.countDocuments();
  if (existingCount > 0) {
    return;
  }

  const docs = DEFAULT_ROLES.map((item) => ({
    _id: new mongoose.Types.ObjectId(item._id),
    id: item.id,
    rolename: item.rolename,
    name: item.name,
    permissions: [...item.permissions],
    pages: [...item.pages],
    count: item.count,
    isActive: item.isActive,
    isDeleted: item.isDeleted,
    createdAt: new Date(item.createdAt),
    updatedAt: new Date(item.updatedAt),
  }));

  await Role.insertMany(docs);
  for (const item of DEFAULT_ROLES) {
    logger.info(`ROLE_SEEDED: ${item.rolename} (${item.id})`);
  }
};
