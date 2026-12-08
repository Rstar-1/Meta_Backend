import { AppError, str } from "../../../../../shared/utils";
import type {
  LoginBody,
  OAuthCallbackBody,
  OAuthProvider,
  OAuthUrlQuery,
  RegisterBody,
  ResetPasswordBody,
  VerifyOtpBody,
} from "./auth.types";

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

const VALID_OAUTH_PROVIDERS = new Set<OAuthProvider>(["facebook", "instagram"]);

const assertValidHttpUrl = (value: string, fieldName: string): string => {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw AppError.badRequest(`${fieldName} must be a valid http or https URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw AppError.badRequest(`${fieldName} must be a valid http or https URL`);
  }
  return parsed.toString();
};

export const validateOAuthProvider = (providerRaw: unknown): OAuthProvider => {
  const provider = str(providerRaw).toLowerCase() as OAuthProvider;
  if (!VALID_OAUTH_PROVIDERS.has(provider)) {
    throw AppError.badRequest("Unsupported OAuth provider. Supported providers: facebook, instagram");
  }
  return provider;
};

export const validateOAuthUrlQuery = (
  query: Partial<OAuthUrlQuery>,
  fallbackRedirectUri?: string
): { redirectUri: string; projectId?: string } => {
  const rawRedirect = str(query.redirectUri) || str(fallbackRedirectUri);
  if (!rawRedirect) {
    throw AppError.badRequest("redirectUri is required");
  }
  const redirectUri = assertValidHttpUrl(rawRedirect, "redirectUri");
  const projectId = str(query.projectId) || undefined;
  return { redirectUri, projectId };
};

export const validateOAuthCallback = (
  body: Partial<OAuthCallbackBody>,
  fallbackRedirectUri?: string
): { code: string; state?: string; redirectUri: string; projectId?: string } => {
  const code = str(body.code);
  if (!code) {
    throw AppError.badRequest("Authorization code is required");
  }
  const rawRedirect = str(body.redirectUri) || str(fallbackRedirectUri);
  if (!rawRedirect) {
    throw AppError.badRequest("redirectUri is required");
  }
  const redirectUri = assertValidHttpUrl(rawRedirect, "redirectUri");
  const state = str(body.state) || undefined;
  const projectId = str(body.projectId) || undefined;
  return { code, state, redirectUri, projectId };
};
