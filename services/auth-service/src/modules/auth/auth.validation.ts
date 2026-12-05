import { AppError, str } from "../../../../../shared/utils";
import type { LoginBody, RegisterBody, ResetPasswordBody, VerifyOtpBody } from "./auth.types";

export const validateRegister = (data: Partial<RegisterBody>): void => {
  const raw = data as Record<string, unknown>;
  const name = str(data.fullname || raw.fullName || raw.name || raw.username || raw.userName);
  if (!name) {
    throw AppError.badRequest("Full name is required");
  }

  const email = str(data.email || raw.userEmail || raw.emailId);
  const mobile = str(data.mobile || raw.phone || raw.phoneNumber || raw.contact);
  if (!email && !mobile) {
    throw AppError.badRequest("Email or mobile is required");
  }

  const password = str(data.password || raw.pass);
  if (!password) {
    throw AppError.badRequest("Password is required");
  }
  if (password.length < 4) {
    throw AppError.badRequest("Password must be at least 4 characters long");
  }
};

export const validateLogin = (data: Partial<LoginBody>): void => {
  const raw = data as Record<string, unknown>;
  const email = str(data.email || raw.userEmail || raw.emailId);
  const mobile = str(data.mobile || raw.phone || raw.phoneNumber || raw.contact);
  const identifier = str(raw.identifier);
  if (!email && !mobile && !identifier) {
    throw AppError.badRequest("Email or mobile is required");
  }

  const password = str(data.password || raw.pass);
  if (!password) {
    throw AppError.badRequest("Password required");
  }
};

export const validateVerifyOtp = (data: Partial<VerifyOtpBody> & { code?: string }): void => {
  const otp = str(data.otp || data.code);
  if (!otp) {
    throw AppError.badRequest("OTP is required");
  }
};

export const validateResetPassword = (data: Partial<ResetPasswordBody>): void => {
  const password = str(data.password);
  if (!password) {
    throw AppError.badRequest("New password is required");
  }
  if (password.length < 4) {
    throw AppError.badRequest("New password must be at least 4 characters long");
  }
};
