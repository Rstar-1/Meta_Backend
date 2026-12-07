import { AppError, str } from "../../../../../shared/utils";
import type { CreateUserBody, UpdateUserBody } from "./user.types";

export const validateCreateUser = (data: Partial<CreateUserBody>): void => {
  const fullname = str(data.fullname || data.fullName || data.name || data.username || data.userName);
  if (!fullname) {
    throw AppError.badRequest("Full name is required");
  }

  const email = str(data.email || data.userEmail || data.emailId);
  const mobile = str(data.mobile || data.phone || data.phoneNumber || data.contact);
  if (!email && !mobile) {
    throw AppError.badRequest("Email or mobile is required");
  }
  if (email && !/^\S+@\S+\.\S+$/.test(email)) {
    throw AppError.badRequest("Invalid email address format");
  }

  const password = str(data.password || data.pass);
  if (!password) {
    throw AppError.badRequest("Password is required");
  }
  if (password.length < 4) {
    throw AppError.badRequest("Password must be at least 4 characters long");
  }
};

export const validateUpdateUser = (data: Partial<UpdateUserBody>): void => {
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email.trim())) {
    throw AppError.badRequest("Invalid email address format");
  }
  if (data.password && typeof data.password === "string" && data.password.length < 4) {
    throw AppError.badRequest("Password must be at least 4 characters long");
  }
};
