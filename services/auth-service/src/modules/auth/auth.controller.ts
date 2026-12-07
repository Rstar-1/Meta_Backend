import { fileUrl } from "../../../../../shared/middlewares";
import type { ApiHandler, EmptyParams } from "../../../../../shared/types/http";
import { successResponse } from "../../../../../shared/utils";
import type {
  ContactBody,
  LoginBody,
  OAuthCallbackBody,
  OAuthUrlQuery,
  RegisterBody,
  RegisterFiles,
  ResetPasswordBody,
  VerifyOtpBody,
} from "./auth.types";
import * as service from "./auth.service";
import {
  validateLogin,
  validateOAuthCallback,
  validateOAuthProvider,
  validateOAuthUrlQuery,
  validateRegister,
  validateResetPassword,
  validateVerifyOtp,
} from "./auth.validation";

export const register: ApiHandler<EmptyParams, RegisterBody> = async (req, res, next) => {
  try {
    const body: RegisterBody = { ...(req.body ?? {}) };
    const files = req.files as RegisterFiles | undefined;

    const image = fileUrl(files?.image?.[0]);
    if (image) body.image = image;

    const documents = {
      gstCertificate: fileUrl(files?.gstCertificate?.[0]),
      panCard: fileUrl(files?.panCard?.[0]),
      shopPhoto: fileUrl(files?.shopPhoto?.[0]),
    };
    if (Object.values(documents).some(Boolean)) body.documents = documents;

    validateRegister(body);
    const data = await service.registerUser(body, req.user);
    successResponse(res, data, data.message);
  } catch (error) {
    next(error);
  }
};

export const verifyOtp: ApiHandler<EmptyParams, VerifyOtpBody> = async (req, res, next) => {
  try {
    validateVerifyOtp(req.body ?? {});
    const data = await service.verifyRegisterOtp(req.body ?? {});
    successResponse(res, data, "Verified");
  } catch (error) {
    next(error);
  }
};

export const login: ApiHandler<EmptyParams, LoginBody> = async (req, res, next) => {
  try {
    validateLogin(req.body ?? {});
    const data = await service.loginUser(req.body ?? {});
    successResponse(res, data, "Login successful");
  } catch (error) {
    next(error);
  }
};

export const logout: ApiHandler = async (_req, res, next) => {
  try {
    const data = await service.logoutUser();
    successResponse(res, data, "Logout successful");
  } catch (error) {
    next(error);
  }
};

export const forgotPassword: ApiHandler<EmptyParams, ContactBody> = async (req, res, next) => {
  try {
    const data = await service.forgotPassword(req.body ?? {});
    successResponse(res, data, "OTP sent successfully");
  } catch (error) {
    next(error);
  }
};

export const verifyForgotPasswordOtp: ApiHandler<EmptyParams, VerifyOtpBody> = async (req, res, next) => {
  try {
    validateVerifyOtp(req.body ?? {});
    const data = await service.verifyForgotPasswordOtp(req.body ?? {});
    successResponse(res, data, "OTP verified successfully");
  } catch (error) {
    next(error);
  }
};

export const resetPassword: ApiHandler<EmptyParams, ResetPasswordBody> = async (req, res, next) => {
  try {
    validateResetPassword(req.body ?? {});
    const data = await service.resetPassword(req.body ?? {}, req.user?.id);
    successResponse(res, data, "Password reset successfully");
  } catch (error) {
    next(error);
  }
};

export const test: ApiHandler = async (_req, res, next) => {
  try {
    successResponse(res, "data", "Test successful");
  } catch (error) {
    next(error);
  }
};

export const getOAuthUrl: ApiHandler<EmptyParams, unknown> = async (req, res, next) => {
  try {
    const provider = validateOAuthProvider(req.params.provider);
    const query = validateOAuthUrlQuery(req.query as Partial<OAuthUrlQuery>);
    const data = await service.getOAuthUrl(provider, query);
    successResponse(res, data, "OAuth URL generated");
  } catch (error) {
    next(error);
  }
};

export const oauthCallback: ApiHandler<EmptyParams, OAuthCallbackBody> = async (req, res, next) => {
  try {
    const provider = validateOAuthProvider(req.params.provider);
    const payload =
      req.method === "GET"
        ? (req.query as Partial<OAuthCallbackBody>)
        : (req.body ?? {});
    const body = validateOAuthCallback(payload);
    const data = await service.oauthLoginCallback(provider, body);
    successResponse(res, data, "OAuth login successful");
  } catch (error) {
    next(error);
  }
};
