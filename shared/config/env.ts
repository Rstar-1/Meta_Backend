import { loadEnvFile } from "../utils/envLoader";

const envType = loadEnvFile();

const required = (key: string): string => {
  const value = process.env[key];
  if (!value) throw new Error(`❌ Missing environment variable: ${key}`);
  return value;
};

const optional = (key: string): string | undefined => process.env[key] || undefined;

const toNumber = (key: string, fallback: number): number => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export interface Env {
  readonly PORT: number;
  readonly GATEWAY_PORT: number;
  readonly ROLE_SERVICE_PORT: number;
  readonly AUTH_SERVICE_PORT: number;
  readonly USER_SERVICE_PORT: number;
  readonly LEADS_SERVICE_PORT: number;
  readonly BUILDER_SERVICE_PORT: number;
  readonly PROJECT_SERVICE_PORT: number;
  readonly SOCIAL_SERVICE_PORT: number;
  readonly BLOG_SERVICE_PORT: number;
  readonly PRODUCT_SERVICE_PORT: number;
  readonly SEO_SERVICE_PORT: number;
  readonly LOCATION_SERVICE_PORT: number;
  readonly NOTIFICATION_SERVICE_PORT: number;
  readonly SCHEDULER_SERVICE_PORT: number;
  readonly HR_SERVICE_PORT: number;
  readonly ACCOUNT_SERVICE_PORT: number;
  readonly CMS_SERVICE_PORT: number;
  readonly ROLE_SERVICE_URL: string;
  readonly AUTH_SERVICE_URL: string;
  readonly USER_SERVICE_URL: string;
  readonly LEADS_SERVICE_URL: string;
  readonly BUILDER_SERVICE_URL: string;
  readonly PROJECT_SERVICE_URL: string;
  readonly SOCIAL_SERVICE_URL: string;
  readonly BLOG_SERVICE_URL: string;
  readonly PRODUCT_SERVICE_URL: string;
  readonly SEO_SERVICE_URL: string;
  readonly LOCATION_SERVICE_URL: string;
  readonly NOTIFICATION_SERVICE_URL: string;
  readonly SCHEDULER_SERVICE_URL: string;
  readonly HR_SERVICE_URL: string;
  readonly ACCOUNT_SERVICE_URL: string;
  readonly CMS_SERVICE_URL: string;
  readonly HOSTINGER_API_BASE_URL: string;
  readonly GITHUB_API_BASE_URL: string;
  readonly NODE_ENV: string;
  readonly DATABASE: string;
  readonly JWT_SECRET: string;
  readonly JWT_EXPIRES_IN: string;
  readonly OTP_EXPIRY_MINUTES: number;
  readonly RATE_LIMIT_WINDOW_MS: number;
  readonly RATE_LIMIT_MAX: number;
  readonly GITHUB_TOKEN: string | undefined;
  readonly GITHUB_OWNER: string;
  readonly GITHUB_REPO: string;
  readonly GITHUB_BRANCH: string;
  readonly GITHUB_FOLDER: string;
  readonly META_APP_ID: string | undefined;
  readonly META_APP_SECRET: string | undefined;
  readonly META_GRAPH_VERSION: string;
  readonly META_CONFIG_ID: string | undefined;
  readonly FACEBOOK_CALLBACK_URL: string;
  readonly INSTAGRAM_CALLBACK_URL: string;
  readonly OAUTH_FRONTEND_REDIRECT_URI: string;
}

export const ENV: Env = Object.freeze({
  PORT: toNumber("PORT", 5000),
  GATEWAY_PORT: toNumber("GATEWAY_PORT", toNumber("PORT", 5000)),
  ROLE_SERVICE_PORT: toNumber("ROLE_SERVICE_PORT", 8001),
  AUTH_SERVICE_PORT: toNumber("AUTH_SERVICE_PORT", 8002),
  USER_SERVICE_PORT: toNumber("USER_SERVICE_PORT", 8003),
  LEADS_SERVICE_PORT: toNumber("LEADS_SERVICE_PORT", 8004),
  BUILDER_SERVICE_PORT: toNumber("BUILDER_SERVICE_PORT", 8017),
  PROJECT_SERVICE_PORT: toNumber("PROJECT_SERVICE_PORT", 8007),
  SOCIAL_SERVICE_PORT: toNumber("SOCIAL_SERVICE_PORT", 8009),
  BLOG_SERVICE_PORT: toNumber("BLOG_SERVICE_PORT", 8010),
  PRODUCT_SERVICE_PORT: toNumber("PRODUCT_SERVICE_PORT", 8011),
  SEO_SERVICE_PORT: toNumber("SEO_SERVICE_PORT", 8012),
  LOCATION_SERVICE_PORT: toNumber("LOCATION_SERVICE_PORT", 8013),
  NOTIFICATION_SERVICE_PORT: toNumber("NOTIFICATION_SERVICE_PORT", 8014),
  SCHEDULER_SERVICE_PORT: toNumber("SCHEDULER_SERVICE_PORT", 8015),
  HR_SERVICE_PORT: toNumber("HR_SERVICE_PORT", 8016),
  ACCOUNT_SERVICE_PORT: toNumber("ACCOUNT_SERVICE_PORT", 8018),
  CMS_SERVICE_PORT: toNumber("CMS_SERVICE_PORT", 8019),
  ROLE_SERVICE_URL: optional("ROLE_SERVICE_URL") ?? `http://localhost:${toNumber("ROLE_SERVICE_PORT", 8001)}`,
  AUTH_SERVICE_URL: optional("AUTH_SERVICE_URL") ?? `http://localhost:${toNumber("AUTH_SERVICE_PORT", 8002)}`,
  USER_SERVICE_URL: optional("USER_SERVICE_URL") ?? `http://localhost:${toNumber("USER_SERVICE_PORT", 8003)}`,
  LEADS_SERVICE_URL: optional("LEADS_SERVICE_URL") ?? `http://localhost:${toNumber("LEADS_SERVICE_PORT", 8004)}`,
  BUILDER_SERVICE_URL: optional("BUILDER_SERVICE_URL") ?? `http://localhost:${toNumber("BUILDER_SERVICE_PORT", 8017)}`,
  PROJECT_SERVICE_URL: optional("PROJECT_SERVICE_URL") ?? `http://localhost:${toNumber("PROJECT_SERVICE_PORT", 8007)}`,
  SOCIAL_SERVICE_URL: optional("SOCIAL_SERVICE_URL") ?? `http://localhost:${toNumber("SOCIAL_SERVICE_PORT", 8009)}`,
  BLOG_SERVICE_URL: optional("BLOG_SERVICE_URL") ?? `http://localhost:${toNumber("BLOG_SERVICE_PORT", 8010)}`,
  PRODUCT_SERVICE_URL: optional("PRODUCT_SERVICE_URL") ?? `http://localhost:${toNumber("PRODUCT_SERVICE_PORT", 8011)}`,
  SEO_SERVICE_URL: optional("SEO_SERVICE_URL") ?? `http://localhost:${toNumber("SEO_SERVICE_PORT", 8012)}`,
  LOCATION_SERVICE_URL: optional("LOCATION_SERVICE_URL") ?? `http://localhost:${toNumber("LOCATION_SERVICE_PORT", 8013)}`,
  NOTIFICATION_SERVICE_URL: optional("NOTIFICATION_SERVICE_URL") ?? `http://localhost:${toNumber("NOTIFICATION_SERVICE_PORT", 8014)}`,
  SCHEDULER_SERVICE_URL: optional("SCHEDULER_SERVICE_URL") ?? `http://localhost:${toNumber("SCHEDULER_SERVICE_PORT", 8015)}`,
  HR_SERVICE_URL: optional("HR_SERVICE_URL") ?? `http://localhost:${toNumber("HR_SERVICE_PORT", 8016)}`,
  ACCOUNT_SERVICE_URL: optional("ACCOUNT_SERVICE_URL") ?? `http://localhost:${toNumber("ACCOUNT_SERVICE_PORT", 8018)}`,
  CMS_SERVICE_URL: optional("CMS_SERVICE_URL") ?? `http://localhost:${toNumber("CMS_SERVICE_PORT", 8019)}`,
  HOSTINGER_API_BASE_URL: optional("HOSTINGER_API_BASE_URL") ?? "https://developers.hostinger.com",
  GITHUB_API_BASE_URL: optional("GITHUB_API_BASE_URL") ?? "https://api.github.com",
  NODE_ENV: envType,
  DATABASE: required("DATABASE"),
  JWT_SECRET: required("JWT_SECRET"),
  JWT_EXPIRES_IN: optional("JWT_EXPIRES_IN") ?? "1d",
  OTP_EXPIRY_MINUTES: toNumber("OTP_EXPIRY_MINUTES", 5),
  RATE_LIMIT_WINDOW_MS: toNumber("RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
  RATE_LIMIT_MAX: toNumber("RATE_LIMIT_MAX", 100),
  GITHUB_TOKEN: optional("GITHUB_TOKEN"),
  GITHUB_OWNER: optional("GITHUB_OWNER") ?? "Rstar-1",
  GITHUB_REPO: optional("GITHUB_REPO") ?? "generic_images",
  GITHUB_BRANCH: optional("GITHUB_BRANCH") ?? "main",
  GITHUB_FOLDER: optional("GITHUB_FOLDER") ?? "ashmita",
  META_APP_ID: optional("META_APP_ID"),
  META_APP_SECRET: optional("META_APP_SECRET"),
  META_GRAPH_VERSION: optional("META_GRAPH_VERSION") ?? "v27.0",
  META_CONFIG_ID: optional("META_CONFIG_ID"),
  FACEBOOK_CALLBACK_URL:
    optional("FACEBOOK_CALLBACK_URL") ??
    `http://localhost:${toNumber("GATEWAY_PORT", toNumber("PORT", 5000))}/api/auth/oauth/facebook/callback`,
  INSTAGRAM_CALLBACK_URL:
    optional("INSTAGRAM_CALLBACK_URL") ??
    `http://localhost:${toNumber("GATEWAY_PORT", toNumber("PORT", 5000))}/api/auth/oauth/instagram/callback`,
  OAUTH_FRONTEND_REDIRECT_URI: optional("OAUTH_FRONTEND_REDIRECT_URI") ?? "http://localhost:5173/login",
});
