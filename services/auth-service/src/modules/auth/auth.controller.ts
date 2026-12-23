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
    const rawQuery = (req.query ?? {}) as Record<string, unknown>;
    const queryClientKey =
      typeof rawQuery.clientKey === "string"
        ? rawQuery.clientKey
        : typeof rawQuery.clientkey === "string"
          ? rawQuery.clientkey
          : typeof rawQuery.client_key === "string"
            ? rawQuery.client_key
            : typeof rawQuery.vendorMobile === "string"
              ? rawQuery.vendorMobile
              : undefined;
    const body: RegisterBody = { ...(req.body ?? {}), ...(queryClientKey && !req.body?.clientKey ? { clientKey: queryClientKey } : {}) };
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
    const query = validateOAuthUrlQuery(
      req.query as Partial<OAuthUrlQuery>,
      service.getDefaultOAuthCallbackUrl(provider)
    );
    const data = await service.getOAuthUrl(provider, query);
    successResponse(res, data, "OAuth URL generated");
  } catch (error) {
    next(error);
  }
};

export const oauthCallback: ApiHandler<EmptyParams, OAuthCallbackBody> = async (req, res, next) => {
  const isBrowserGet = req.method === "GET";
  try {
    const provider = validateOAuthProvider(req.params.provider);
    if (isBrowserGet) {
      const q = req.query as Record<string, unknown>;
      const oauthError = String(q.error_description || q.error || "").trim();
      if (oauthError) {
        const errUrl = new URL(service.getFrontendOAuthRedirectUri());
        errUrl.searchParams.set("error_description", oauthError);
        errUrl.searchParams.set("provider", provider);
        res.redirect(errUrl.toString());
        return;
      }
    }

    const payload = isBrowserGet
      ? (req.query as Partial<OAuthCallbackBody>)
      : (req.body ?? {});
    const body = validateOAuthCallback(
      payload,
      isBrowserGet ? service.getDefaultOAuthCallbackUrl(provider) : undefined
    );
    const data = await service.oauthLoginCallback(provider, body);

    if (isBrowserGet) {
      const redirectUrl = new URL(service.getFrontendOAuthRedirectUri());
      redirectUrl.searchParams.set("token", data.token);
      redirectUrl.searchParams.set("user", JSON.stringify(data.user));
      redirectUrl.searchParams.set("provider", provider);
      res.redirect(redirectUrl.toString());
      return;
    }

    successResponse(res, data, "OAuth login successful");
  } catch (error) {
    if (isBrowserGet) {
      const errUrl = new URL(service.getFrontendOAuthRedirectUri());
      errUrl.searchParams.set(
        "error_description",
        error instanceof Error ? error.message : "OAuth login failed"
      );
      res.redirect(errUrl.toString());
      return;
    }
    next(error);
  }
};
