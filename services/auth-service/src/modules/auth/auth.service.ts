import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { ENV } from "../../../../../shared/config/env";
import { messages, PERMISSIONS, roles } from "../../../../../shared/constants";
import { DOMAIN_EVENTS, eventBus } from "../../../../../shared/events";
import { hasPermission } from "../../../../../shared/middlewares";
import { Otp, Project, Role, User, type UserDocument } from "../../../../../shared/models";
import type { AuthUser } from "../../../../../shared/types/express";
import {
  AppError,
  fetchProjectCredentialsFromService,
  isObjectId,
  jwt,
  logger,
  parseAddress,
  parseSocial,
  resolveRole,
  str,
  toBool,
  userWithRole,
} from "../../../../../shared/utils";
import { generateAndSendOtp, verifyOtp } from "../otp/otp.service";
import type {
  ContactBody,
  LoginBody,
  OAuthCallbackBody,
  OAuthProvider,
  OAuthUrlQuery,
  RegisterBody,
  ResetPasswordBody,
  VerifyOtpBody,
} from "./auth.types";
import {
  validateOAuthCallback,
  validateOAuthProvider,
  validateOAuthUrlQuery,
} from "./auth.validation";

const normalizeContact = ({ email, mobile }: ContactBody) => ({
  email: email ? str(email).toLowerCase() : undefined,
  mobile: mobile ? str(mobile) : undefined,
});

const contactOr = ({ email, mobile }: ContactBody) => {
  const or: Array<{ email: string } | { mobile: string }> = [];
  if (email) or.push({ email });
  if (mobile) or.push({ mobile });
  return or;
};

export const registerUser = async (data: RegisterBody, requester?: AuthUser) => {
  const raw = data as Record<string, unknown>;
  const fullname = str(data.fullname || raw.fullName || raw.name || raw.username || raw.userName);
  const emailInput = data.email || raw.userEmail || raw.emailId;
  const mobileInput = data.mobile || raw.phone || raw.phoneNumber || raw.contact;
  const email = emailInput ? str(emailInput).toLowerCase() : undefined;
  const mobile = mobileInput ? str(mobileInput) : undefined;
  const password = str(data.password || raw.pass);

  if (!email && !mobile) throw AppError.badRequest("Email or mobile is required");
  if (!password) throw AppError.badRequest("Password is required");
  if (!fullname) throw AppError.badRequest("Full name is required");

  const queryOr = contactOr({ email, mobile });
  const rawClientKey = str(data.clientKey || raw.client_key || raw.clientkey || raw.vendorMobile);

  if (queryOr.length > 0) {
    const existing = await User.findOne({ $or: queryOr, isDeleted: false });
    if (existing) {
      if (existing.isOtpVerified) {
        throw AppError.conflict("User already exists with this email or mobile");
      }
      existing.fullname = fullname;
      existing.password = password;
      if (email) existing.email = email;
      if (mobile) existing.mobile = mobile;

      const existingRoleName = String(existing.role || "").toLowerCase().trim();
      const isExistingUserRole = existingRoleName === "user" || existingRoleName === "customer";
      existing.clientKey = isExistingUserRole && rawClientKey ? rawClientKey : null;

      await existing.save();
      await generateAndSendOtp({ mobile: existing.mobile, email: existing.email, purpose: "REGISTER" });
      return {
        message: "OTP sent successfully",
        id: existing.id,
        mobile: existing.mobile,
        email: existing.email,
        contact: existing.mobile || existing.email,
      };
    }
  }

  const roleDoc = await resolveRole(data);
  const privileged = !!requester && hasPermission(requester, [PERMISSIONS.USER_CREATE]);
  const isOtpVerified = privileged && data.isOtpVerified !== undefined ? toBool(data.isOtpVerified) : false;
  const validRoleId = roleDoc?._id && isObjectId(roleDoc._id.toString()) ? roleDoc._id : undefined;

  const assignedRoleName = String(roleDoc?.rolename || roleDoc?.name || data.role || data.rolename || "customer")
    .toLowerCase()
    .trim();
  const isUserRole = assignedRoleName === "user" || assignedRoleName === "customer";
  const clientKeyToStore = isUserRole && rawClientKey ? rawClientKey : null;

  const user = await User.create({
    ...(privileged && str(data.id) ? { id: str(data.id) } : {}),
    fullname,
    email: email || undefined,
    mobile: mobile || undefined,
    password,
    roleId: validRoleId,
    role: roleDoc?.rolename || "customer",
    clientKey: clientKeyToStore,
    isActive: privileged && data.isActive !== undefined ? toBool(data.isActive) : true,
    isOtpVerified,
    image: data.image ?? "",
    address: parseAddress(data.address),
    social: parseSocial(data.social),
    documents: data.documents ?? null,
  });

  if (roleDoc?._id) {
    await Role.updateOne({ _id: roleDoc._id }, { $inc: { count: 1 } });
  }

  if (!isOtpVerified) {
    await generateAndSendOtp({ mobile: user.mobile, email: user.email, purpose: "REGISTER" });
    eventBus.publish(DOMAIN_EVENTS.AUTH_REGISTERED, { entityId: user.id, metadata: { isOtpVerified: false } });
    return {
      message: "OTP sent successfully",
      id: user.id,
      mobile: user.mobile,
      email: user.email,
      contact: user.mobile || user.email,
    };
  }

  eventBus.publish(DOMAIN_EVENTS.AUTH_REGISTERED, { entityId: user.id, metadata: { isOtpVerified: true } });
  return {
    message: "User registered successfully",
    id: user.id,
    mobile: user.mobile,
    email: user.email,
    user: userWithRole(user, roleDoc),
  };
};

export const verifyRegisterOtp = async (body: VerifyOtpBody) => {
  if (!body.otp) throw AppError.badRequest("OTP is required");
  const { email, mobile } = normalizeContact(body);

  await verifyOtp({ mobile, email, otp: body.otp });

  const user = await User.findOneAndUpdate(
    { isDeleted: false, ...(mobile ? { mobile } : {}), ...(email ? { email } : {}) },
    { isOtpVerified: true, isActive: true },
    { new: true }
  );
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);

  const roleDoc = await Role.findById(user.roleId);
  eventBus.publish(DOMAIN_EVENTS.AUTH_OTP_VERIFIED, { entityId: user.id });
  return { message: "User verified successfully", user: userWithRole(user, roleDoc) };
};

const buildAuthSession = async (
  user: UserDocument,
  provider?: OAuthProvider
) => {
  let roleDoc =
    user.roleId && isObjectId(user.roleId)
      ? await Role.findOne({ _id: user.roleId, isDeleted: false })
      : null;
  if (!roleDoc) {
    const roleName = (user.role || roles.CUSTOMER).toLowerCase();
    roleDoc = await Role.findOne({
      $or: [{ rolename: roleName }, { name: roleName }],
      isDeleted: false,
    });
  }
  const summary = userWithRole(user, roleDoc);

  const token = jwt.generateToken(
    {
      id: user._id.toString(),
      userId: user.id,
      ...(user.email ? { email: user.email } : {}),
      role: summary.role,
      roleId: (roleDoc?._id ?? user.roleId ?? "").toString(),
      permissions: summary.permissions,
      pages: summary.pages,
    },
    ENV.JWT_SECRET,
    ENV.JWT_EXPIRES_IN
  );

  eventBus.publish(DOMAIN_EVENTS.AUTH_LOGGED_IN, {
    entityId: user.id,
    metadata: { role: summary.role, ...(provider ? { provider } : {}) },
  });
  return { user: summary, token };
};

export const loginUser = async (body: LoginBody) => {
  if (!body.password) throw AppError.badRequest("Password required");

  const or = contactOr(normalizeContact(body));
  if (or.length === 0) throw AppError.badRequest("Email or mobile is required");

  const user = await User.findOne({ isDeleted: false, $or: or }).select("+password");
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);
  if (!user.isActive) throw AppError.forbidden("Inactive user");
  if (!user.isOtpVerified) throw AppError.forbidden("Verify OTP first");

  const match = await bcrypt.compare(body.password, user.password);
  if (!match) {
    user.loginAttempts = (user.loginAttempts ?? 0) + 1;
    await user.save();
    throw AppError.unauthorized(messages.INVALID_CREDENTIALS);
  }

  user.loginAttempts = 0;
  user.lastLogin = new Date();
  await user.save();

  return buildAuthSession(user);
};

export const logoutUser = async () => ({ message: "Logout successful" });

export const forgotPassword = async (body: ContactBody) => {
  const or = contactOr(normalizeContact(body));
  if (or.length === 0) throw AppError.badRequest("Email or mobile is required");

  const user = await User.findOne({ isDeleted: false, $or: or });
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);

  await generateAndSendOtp({ mobile: user.mobile, email: user.email, purpose: "FORGOT_PASSWORD" });

  return {
    message: "OTP sent successfully",
    mobile: user.mobile,
    email: user.email,
    contact: user.mobile || user.email,
  };
};

export const verifyForgotPasswordOtp = async (body: VerifyOtpBody) => {
  if (!body.otp) throw AppError.badRequest("OTP is required");
  const { email, mobile } = normalizeContact(body);
  await verifyOtp({ mobile, email, otp: body.otp, purpose: "FORGOT_PASSWORD" });
  return { message: "OTP verified successfully" };
};

export const resetPassword = async (
  body: ResetPasswordBody & { id?: string; userId?: string; currentPassword?: string },
  authUserId?: string
) => {
  if (!body.password) throw AppError.badRequest("New password is required");

  const targetId = authUserId || body.id || body.userId;
  if (targetId) {
    const idFilter = isObjectId(targetId) ? { _id: targetId } : { id: targetId };
    const user = await User.findOne({ ...idFilter, isDeleted: false }).select("+password");
    if (user) {
      if (!body.currentPassword) {
        throw AppError.badRequest("Current password is required");
      }
      if (!user.password) {
        throw AppError.badRequest("User password not set");
      }
      const isMatch = await bcrypt.compare(body.currentPassword, user.password);
      if (!isMatch) {
        throw AppError.badRequest("Current password does not match");
      }
      user.password = body.password;
      await user.save();
      return { message: "Password updated successfully" };
    }
  }

  const { email, mobile } = normalizeContact(body);
  if (!email && !mobile) throw AppError.badRequest("Email or mobile is required");

  const contact = { ...(mobile ? { mobile } : {}), ...(email ? { email } : {}) };

  const otpRecord = await Otp.findOne({
    purpose: "FORGOT_PASSWORD",
    isVerified: true,
    expiresAt: { $gt: new Date() },
    ...contact,
  });
  if (!otpRecord) {
    const user = await User.findOne({ isDeleted: false, ...contact }).select("+password");
    if (user) {
      if (!body.currentPassword) {
        throw AppError.badRequest("Current password or OTP verification is required");
      }
      if (!user.password) {
        throw AppError.badRequest("User password not set");
      }
      const isMatch = await bcrypt.compare(body.currentPassword, user.password);
      if (!isMatch) {
        throw AppError.badRequest("Current password does not match");
      }
      user.password = body.password;
      await user.save();
      return { message: "Password updated successfully" };
    }
    throw AppError.badRequest("OTP verification required or OTP expired");
  }

  const user = await User.findOne({ isDeleted: false, ...contact });
  if (!user) throw AppError.notFound(messages.USER_NOT_FOUND);

  user.password = body.password;
  await user.save();
  await Otp.deleteOne({ _id: otpRecord._id });
  eventBus.publish(DOMAIN_EVENTS.AUTH_PASSWORD_RESET, { entityId: user.id });

  return { message: "Password reset successfully" };
};

const META_DIALOG_BASE = "https://www.facebook.com";
const META_GRAPH_BASE = "https://graph.facebook.com";
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

const OAUTH_SCOPES: Record<OAuthProvider, string[]> = {
  facebook: [
    "email",
    "public_profile",
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
    "read_insights",
  ],
  instagram: [
    "email",
    "public_profile",
    "instagram_basic",
    "instagram_content_publish",
    "instagram_manage_insights",
    "pages_show_list",
    "pages_read_engagement",
  ],
};

interface MetaOAuthConfig {
  appId: string;
  appSecret: string;
  graphVersion: string;
  configId?: string;
  defaultCallbackUrl: string;
  projectId?: string;
}

export const getDefaultOAuthCallbackUrl = (provider: OAuthProvider): string =>
  provider === "instagram" ? ENV.INSTAGRAM_CALLBACK_URL : ENV.FACEBOOK_CALLBACK_URL;

export const getFrontendOAuthRedirectUri = (): string => ENV.OAUTH_FRONTEND_REDIRECT_URI;

const cleanMetaConfigId = (raw: unknown): string | undefined => {
  const val = str(raw).replace(/^META_CONFIG_ID=/i, "").trim();
  if (!val || /^your_config_id$/i.test(val)) return undefined;
  return val;
};

interface MetaPageAccount {
  id: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: {
    id: string;
    username?: string;
    name?: string;
  };
}

interface MetaUserProfile {
  id: string;
  name?: string;
  email?: string;
  picture?: { data?: { url?: string } };
}

const signStatePayload = (encodedPayload: string): string =>
  crypto.createHmac("sha256", ENV.JWT_SECRET).update(encodedPayload).digest("base64url");

export const createOAuthState = (provider: OAuthProvider, projectId?: string): string => {
  const payload = Buffer.from(
    JSON.stringify({
      p: provider,
      ...(projectId ? { pid: projectId } : {}),
      n: crypto.randomBytes(12).toString("hex"),
      t: Date.now(),
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${signStatePayload(payload)}`;
};

export const verifyOAuthState = (
  stateRaw: string | undefined,
  expectedProvider: OAuthProvider
): { projectId?: string } => {
  if (!stateRaw) return {};
  const parts = stateRaw.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw AppError.badRequest("Invalid OAuth state parameter");
  }
  const [payloadPart, signaturePart] = parts;
  const expectedSig = signStatePayload(payloadPart);
  const sigBuf = Buffer.from(signaturePart);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw AppError.badRequest("Invalid OAuth state signature");
  }

  let parsed: { p?: string; pid?: string; t?: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")) as {
      p?: string;
      pid?: string;
      t?: number;
    };
  } catch {
    throw AppError.badRequest("Malformed OAuth state payload");
  }

  if (parsed.p !== expectedProvider) {
    throw AppError.badRequest("OAuth state provider mismatch");
  }
  if (typeof parsed.t === "number" && Date.now() - parsed.t > OAUTH_STATE_TTL_MS) {
    throw AppError.badRequest("OAuth login session expired. Please try again.");
  }

  return { projectId: str(parsed.pid) || undefined };
};

const specsFromList = (items?: Array<{ name?: string; token?: string }>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const item of Array.isArray(items) ? items : []) {
    const key = str(item?.name).toUpperCase();
    const val = str(item?.token);
    if (key && val) out[key] = val;
  }
  return out;
};

const pickMetaAppIdFromSpecs = (provider: OAuthProvider, specs: Record<string, string>): string =>
  provider === "instagram"
    ? str(specs.INSTAGRAM_APP_ID) || str(specs.META_APP_ID) || str(specs.FACEBOOK_APP_ID)
    : str(specs.META_APP_ID) || str(specs.FACEBOOK_APP_ID);

const pickMetaAppId = (provider: OAuthProvider, specs: Record<string, string>): string =>
  provider === "instagram"
    ? pickMetaAppIdFromSpecs(provider, specs) ||
      str(process.env.INSTAGRAM_APP_ID) ||
      str(process.env.META_APP_ID) ||
      str(process.env.FACEBOOK_APP_ID)
    : pickMetaAppIdFromSpecs(provider, specs) ||
      str(process.env.META_APP_ID) ||
      str(process.env.FACEBOOK_APP_ID);

const pickMetaAppSecret = (provider: OAuthProvider, specs: Record<string, string>): string =>
  provider === "instagram"
    ? str(specs.INSTAGRAM_APP_SECRET) ||
      str(specs.META_APP_SECRET) ||
      str(specs.FACEBOOK_APP_SECRET) ||
      str(process.env.INSTAGRAM_APP_SECRET) ||
      str(process.env.META_APP_SECRET) ||
      str(process.env.FACEBOOK_APP_SECRET)
    : str(specs.META_APP_SECRET) ||
      str(specs.FACEBOOK_APP_SECRET) ||
      str(process.env.META_APP_SECRET) ||
      str(process.env.FACEBOOK_APP_SECRET);

const resolveMetaOAuthConfig = async (
  provider: OAuthProvider,
  projectId?: string,
  requireSecret = false
): Promise<MetaOAuthConfig> => {
  const projectCreds = await fetchProjectCredentialsFromService("socialmedia", projectId, "auth-service");
  let specs: Record<string, string> = projectCreds?.specs ?? {};
  let resolvedProjectId = projectCreds?.projectId || projectId;

  let appId = pickMetaAppId(provider, specs);
  let appSecret = pickMetaAppSecret(provider, specs);

  if ((!appId || (requireSecret && !appSecret)) && mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    const socialProjects = await Project.find({ type: "socialmedia", isActive: true, isDeleted: false })
      .sort({ createdAt: -1 })
      .select("id specifications")
      .lean();
    for (const proj of socialProjects) {
      const candidateSpecs = specsFromList(proj.specifications);
      const candidateId = pickMetaAppId(provider, candidateSpecs);
      const candidateSecret = pickMetaAppSecret(provider, candidateSpecs);
      if (candidateId && (!requireSecret || candidateSecret)) {
        specs = candidateSpecs;
        appId = candidateId;
        appSecret = candidateSecret;
        resolvedProjectId = str(proj.id) || String(proj._id);
        break;
      }
    }
  }

  const usingEnvAppId = !pickMetaAppIdFromSpecs(provider, specs);
  const graphVersion = str(specs.META_GRAPH_VERSION) || str(process.env.META_GRAPH_VERSION) || "v22.0";
  const rawConfigId =
    provider === "facebook"
      ? specs.META_CONFIG_ID || (usingEnvAppId ? process.env.META_CONFIG_ID : undefined)
      : specs.INSTAGRAM_CONFIG_ID || (usingEnvAppId ? process.env.INSTAGRAM_CONFIG_ID : undefined);
  const configId = cleanMetaConfigId(rawConfigId);
  const defaultCallbackUrl =
    provider === "instagram"
      ? str(specs.INSTAGRAM_CALLBACK_URL) ||
        str(specs.INSTAGRAM_REDIRECT_URI) ||
        getDefaultOAuthCallbackUrl(provider)
      : str(specs.FACEBOOK_CALLBACK_URL) ||
        str(specs.META_REDIRECT_URI) ||
        getDefaultOAuthCallbackUrl(provider);

  if (!appId) {
    throw AppError.badRequest(
      "META_APP_ID is not configured. Add META_APP_ID in an active Social Media project or env/dev.env."
    );
  }
  if (requireSecret && !appSecret) {
    throw AppError.badRequest(
      "META_APP_SECRET is not configured. Add META_APP_SECRET in an active Social Media project or env/dev.env."
    );
  }

  return {
    appId,
    appSecret,
    graphVersion,
    configId,
    defaultCallbackUrl,
    projectId: resolvedProjectId,
  };
};

const fetchMetaJson = async <T = Record<string, unknown>>(url: string): Promise<T> => {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number };
  };
  if (!res.ok || data?.error) {
    throw AppError.badRequest(
      data?.error?.message || `Meta Graph API request failed with status ${res.status}`
    );
  }
  return data;
};

const upsertSocialMediaProjectFromOAuth = async (params: {
  provider: OAuthProvider;
  userObjectId: mongoose.Types.ObjectId;
  fullname: string;
  metaProfile: MetaUserProfile;
  accessToken: string;
  pages: MetaPageAccount[];
  config: MetaOAuthConfig;
}): Promise<void> => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return;

  const firstPage = params.pages[0];
  const igPage = params.pages.find((p) => p.instagram_business_account?.id);
  const igAccount = igPage?.instagram_business_account;
  const igToken = str(igPage?.access_token) || params.accessToken;

  const updates: Record<string, string> = {
    META_USER_ID: params.metaProfile.id,
    META_ACCESS_TOKEN: params.accessToken,
    META_APP_ID: params.config.appId,
    META_APP_SECRET: params.config.appSecret,
    META_GRAPH_VERSION: params.config.graphVersion,
  };
  if (firstPage?.id) updates.FACEBOOK_PAGE_ID = firstPage.id;
  if (firstPage?.access_token) updates.FACEBOOK_PAGE_ACCESS_TOKEN = firstPage.access_token;
  if (igAccount?.id) {
    updates.INSTAGRAM_BUSINESS_ACCOUNT_ID = igAccount.id;
    updates.INSTAGRAM_ACCESS_TOKEN = igToken;
  }

  const existing = await Project.findOne({
    type: "socialmedia",
    isDeleted: false,
    specifications: {
      $elemMatch: { name: "META_USER_ID", token: params.metaProfile.id },
    },
  });

  if (existing) {
    const specMap = new Map<string, string>();
    for (const item of existing.specifications) {
      if (item.name && item.token) specMap.set(item.name.toUpperCase(), item.token);
    }
    for (const [k, v] of Object.entries(updates)) {
      if (v) specMap.set(k, v);
    }
    existing.set(
      "specifications",
      Array.from(specMap.entries()).map(([name, token]) => ({ name, token }))
    );
    existing.isActive = true;
    await existing.save();
    return;
  }

  const label = igAccount?.username
    ? `Instagram @${igAccount.username}`
    : firstPage?.name
      ? `Facebook - ${firstPage.name}`
      : `${params.provider === "instagram" ? "Instagram" : "Facebook"} - ${params.fullname}`;

  await Project.create({
    title: label,
    description: `Connected via ${params.provider} OAuth (${params.metaProfile.name || params.fullname})`,
    type: "socialmedia",
    specifications: Object.entries(updates)
      .filter(([, token]) => Boolean(token))
      .map(([name, token]) => ({ name, token })),
    isActive: true,
    createdBy: params.userObjectId,
  });
};

export const getOAuthUrl = async (providerRaw: unknown, query: Partial<OAuthUrlQuery>) => {
  const provider = validateOAuthProvider(providerRaw);
  const config = await resolveMetaOAuthConfig(provider, str(query.projectId) || undefined, false);
  const { redirectUri } = validateOAuthUrlQuery(query, config.defaultCallbackUrl);
  const state = createOAuthState(provider, config.projectId);

  const authUrl = new URL(`${META_DIALOG_BASE}/${config.graphVersion}/dialog/oauth`);
  authUrl.searchParams.set("client_id", config.appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("display", "popup");
  if (config.configId) {
    authUrl.searchParams.set("config_id", config.configId);
    authUrl.searchParams.set("override_default_response_type", "true");
  } else {
    authUrl.searchParams.set("scope", OAUTH_SCOPES[provider].join(","));
  }

  return {
    provider,
    url: authUrl.toString(),
    state,
    redirectUri,
  };
};

export const oauthLoginCallback = async (
  providerRaw: unknown,
  body: Partial<OAuthCallbackBody>
) => {
  const provider = validateOAuthProvider(providerRaw);
  const stateData = verifyOAuthState(str(body.state) || undefined, provider);
  const config = await resolveMetaOAuthConfig(
    provider,
    str(body.projectId) || stateData.projectId,
    true
  );
  const { code, redirectUri } = validateOAuthCallback(body, config.defaultCallbackUrl);

  const tokenUrl = new URL(`${META_GRAPH_BASE}/${config.graphVersion}/oauth/access_token`);
  tokenUrl.searchParams.set("client_id", config.appId);
  tokenUrl.searchParams.set("client_secret", config.appSecret);
  tokenUrl.searchParams.set("redirect_uri", redirectUri);
  tokenUrl.searchParams.set("code", code);

  const tokenRes = await fetchMetaJson<{ access_token?: string }>(tokenUrl.toString());
  const shortToken = str(tokenRes.access_token);
  if (!shortToken) {
    throw AppError.badRequest("Meta OAuth did not return an access token");
  }

  let accessToken = shortToken;
  try {
    const longUrl = new URL(`${META_GRAPH_BASE}/${config.graphVersion}/oauth/access_token`);
    longUrl.searchParams.set("grant_type", "fb_exchange_token");
    longUrl.searchParams.set("client_id", config.appId);
    longUrl.searchParams.set("client_secret", config.appSecret);
    longUrl.searchParams.set("fb_exchange_token", shortToken);
    const longRes = await fetchMetaJson<{ access_token?: string }>(longUrl.toString());
    if (str(longRes.access_token)) {
      accessToken = str(longRes.access_token);
    }
  } catch {
    /* keep short-lived token if long-lived exchange is unavailable */
  }

  const profileUrl = new URL(`${META_GRAPH_BASE}/${config.graphVersion}/me`);
  profileUrl.searchParams.set("fields", "id,name,email,picture.type(large){url}");
  profileUrl.searchParams.set("access_token", accessToken);
  const profile = await fetchMetaJson<MetaUserProfile>(profileUrl.toString());
  if (!str(profile.id)) {
    throw AppError.badRequest("Unable to read Meta user profile");
  }

  let pages: MetaPageAccount[] = [];
  try {
    const accountsUrl = new URL(`${META_GRAPH_BASE}/${config.graphVersion}/me/accounts`);
    accountsUrl.searchParams.set(
      "fields",
      "id,name,access_token,instagram_business_account{id,username,name}"
    );
    accountsUrl.searchParams.set("access_token", accessToken);
    const accountsRes = await fetchMetaJson<{ data?: MetaPageAccount[] }>(accountsUrl.toString());
    pages = Array.isArray(accountsRes.data) ? accountsRes.data : [];
  } catch (err) {
    logger.warn(`[auth-service] Meta /me/accounts fetch skipped: ${(err as Error).message}`);
  }

  const email = str(profile.email).toLowerCase() || undefined;
  const pictureUrl = str(profile.picture?.data?.url);
  const fullname = str(profile.name) || (email ? email.split("@")[0] : `${provider} User`);

  const findOr: Array<Record<string, unknown>> = [
    { social: { $elemMatch: { metaId: profile.id } } },
  ];
  if (email) {
    findOr.unshift({ email });
  }

  let user = await User.findOne({ isDeleted: false, $or: findOr });
  const socialEntry = {
    provider,
    metaId: profile.id,
    name: fullname,
    ...(email ? { email } : {}),
    accessToken,
    pages: pages.map((p) => ({
      id: p.id,
      name: p.name,
      ...(p.instagram_business_account?.id
        ? {
            instagramBusinessAccountId: p.instagram_business_account.id,
            instagramUsername: p.instagram_business_account.username,
          }
        : {}),
    })),
    connectedAt: new Date().toISOString(),
  };

  if (user) {
    if (!user.isActive) {
      throw AppError.forbidden("Inactive user");
    }
    user.isOtpVerified = true;
    user.lastLogin = new Date();
    user.loginAttempts = 0;
    if (!user.image && pictureUrl) user.image = pictureUrl;
    if (!user.email && email) user.email = email;

    const existingSocial = Array.isArray(user.social) ? [...user.social] : [];
    const idx = existingSocial.findIndex(
      (item) =>
        item &&
        typeof item === "object" &&
        ((item as Record<string, unknown>).metaId === profile.id ||
          (item as Record<string, unknown>).provider === provider)
    );
    if (idx >= 0) {
      existingSocial[idx] = socialEntry;
    } else {
      existingSocial.push(socialEntry);
    }
    user.social = existingSocial;
    user.markModified("social");
    await user.save();
  } else {
    const roleDoc = await resolveRole({ role: roles.CUSTOMER });
    const validRoleId = roleDoc?._id && isObjectId(roleDoc._id.toString()) ? roleDoc._id : undefined;
    user = await User.create({
      fullname,
      ...(email ? { email } : {}),
      password: crypto.randomBytes(24).toString("hex"),
      roleId: validRoleId,
      role: roleDoc?.rolename || roles.CUSTOMER,
      isActive: true,
      isOtpVerified: true,
      image: pictureUrl,
      social: [socialEntry],
      lastLogin: new Date(),
    });
    if (roleDoc?._id) {
      await Role.updateOne({ _id: roleDoc._id }, { $inc: { count: 1 } });
    }
  }

  try {
    await upsertSocialMediaProjectFromOAuth({
      provider,
      userObjectId: user._id,
      fullname: user.fullname,
      metaProfile: profile,
      accessToken,
      pages,
      config,
    });
  } catch (err) {
    logger.warn(`[auth-service] SocialMedia project sync skipped: ${(err as Error).message}`);
  }

  const session = await buildAuthSession(user, provider);
  return {
    ...session,
    oauth: {
      provider,
      metaUserId: profile.id,
      pagesCount: pages.length,
      instagramAccountsCount: pages.filter((p) => Boolean(p.instagram_business_account?.id)).length,
    },
  };
};
