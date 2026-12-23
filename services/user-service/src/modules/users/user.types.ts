import type { ListQuery } from "../../../../../shared/utils";

export interface UserListQuery extends ListQuery {
  website?: string | boolean;
  roleId?: string;
  role?: string;
  rolename?: string;
  userId?: string;
  createdBy?: string;
  vendorMobile?: string;
  clientKey?: string;
  email?: string;
}

export interface CreateUserBody {
  id?: string;
  fullname?: string;
  fullName?: string;
  name?: string;
  username?: string;
  userName?: string;
  email?: string;
  userEmail?: string;
  emailId?: string;
  mobile?: string;
  phone?: string;
  phoneNumber?: string;
  contact?: string;
  password?: string;
  pass?: string;
  image?: string;
  alternatelogo?: string;
  config?: unknown;
  address?: unknown;
  social?: unknown;
  documents?: Record<string, string | undefined> | null;
  roleId?: string;
  rolename?: string;
  role?: string;
  clientKey?: string | null;
  client_key?: string | null;
  isActive?: boolean | string;
  isOtpVerified?: boolean | string;
}

export interface UpdateUserBody {
  fullname?: string;
  email?: string;
  mobile?: string;
  image?: string;
  alternatelogo?: string;
  config?: unknown;
  password?: string;
  address?: unknown;
  social?: unknown;
  documents?: Record<string, string | undefined> | null;
  roleId?: string;
  rolename?: string;
  role?: string;
  clientKey?: string | null;
  isActive?: boolean | string;
  isOtpVerified?: boolean | string;
  isDeleted?: boolean | string;
}

export type DocumentField = "image" | "alternatelogo" | "gstCertificate" | "panCard" | "shopPhoto";
export type UploadedDocuments = Partial<Record<DocumentField, Express.Multer.File[]>>;
