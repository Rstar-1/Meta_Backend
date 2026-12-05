export interface RegisterBody {
  id?: string;
  fullname?: string;
  email?: string;
  mobile?: string;
  password?: string;
  roleId?: string;
  rolename?: string;
  role?: string;
  clientKey?: string;
  image?: string;
  address?: unknown;
  social?: unknown;
  documents?: Record<string, string | undefined> | null;
  isOtpVerified?: boolean | string;
  isActive?: boolean | string;
}

export interface VerifyOtpBody {
  mobile?: string;
  email?: string;
  otp?: string;
}

export interface LoginBody {
  email?: string;
  mobile?: string;
  password?: string;
}

export interface ContactBody {
  email?: string;
  mobile?: string;
}

export interface ResetPasswordBody extends ContactBody {
  password?: string;
  currentPassword?: string;
  id?: string;
  userId?: string;
}

export interface OtpTarget {
  mobile?: string | null;
  email?: string | null;
}

export type RegisterFileField = "image" | "gstCertificate" | "panCard" | "shopPhoto";
export type RegisterFiles = Partial<Record<RegisterFileField, Express.Multer.File[]>>;
