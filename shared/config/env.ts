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
  readonly LOGS_SERVICE_PORT: number;
  readonly HOSTINGER_SERVICE_PORT: number;
  readonly PROJECT_SERVICE_PORT: number;
  readonly GITHUB_SERVICE_PORT: number;
  readonly ROLE_SERVICE_URL: string;
  readonly AUTH_SERVICE_URL: string;
  readonly USER_SERVICE_URL: string;
  readonly LEADS_SERVICE_URL: string;
  readonly LOGS_SERVICE_URL: string;
  readonly HOSTINGER_SERVICE_URL: string;
  readonly PROJECT_SERVICE_URL: string;
  readonly GITHUB_SERVICE_URL: string;
  readonly HOSTINGER_TOKEN: string | undefined;
  readonly HOSTINGER_API_BASE_URL: string;
  readonly NODE_ENV: string;
  readonly DATABASE: string;
  readonly JWT_SECRET: string;
  readonly JWT_EXPIRES_IN: string;
  readonly REFRESH_TOKEN_SECRET: string | undefined;
  readonly REFRESH_TOKEN_EXPIRES_IN: string;
  readonly OTP_EXPIRY_MINUTES: number;
  readonly RATE_LIMIT_WINDOW_MS: number;
  readonly RATE_LIMIT_MAX: number;
  readonly TWILIO_ACCOUNT_SID: string | undefined;
  readonly TWILIO_AUTH_TOKEN: string | undefined;
  readonly TWILIO_PHONE_NUMBER: string | undefined;
  readonly TWILIO_WHATSAPP_NUMBER: string;
  readonly TWILIO_STATUS_CALLBACK_URL: string | undefined;
  readonly WHATSAPP_ACCESS_TOKEN: string | undefined;
  readonly WHATSAPP_PHONE_NUMBER_ID: string | undefined;
  readonly WHATSAPP_API_VERSION: string;
  readonly WHATSAPP_DEFAULT_TEMPLATE: string | undefined;
  readonly WHATSAPP_TEMPLATE_LANGUAGE: string;
  readonly SMTP_HOST: string;
  readonly SMTP_PORT: number;
  readonly SMTP_SECURE: boolean;
  readonly SMTP_USER: string | undefined;
  readonly SMTP_PASS: string | undefined;
  readonly SENDER_EMAIL: string;
  readonly SENDER_NAME: string;
  readonly GITHUB_TOKEN: string | undefined;
  readonly GITHUB_OWNER: string;
  readonly GITHUB_REPO: string;
  readonly GITHUB_BRANCH: string;
  readonly GITHUB_FOLDER: string;
  readonly GITHUB_API_BASE_URL: string;
}

export const ENV: Env = Object.freeze({
  PORT: toNumber("PORT", 5000),
  GATEWAY_PORT: toNumber("GATEWAY_PORT", toNumber("PORT", 5000)),
  ROLE_SERVICE_PORT: toNumber("ROLE_SERVICE_PORT", 8001),
  AUTH_SERVICE_PORT: toNumber("AUTH_SERVICE_PORT", 8002),
  USER_SERVICE_PORT: toNumber("USER_SERVICE_PORT", 8003),
  LEADS_SERVICE_PORT: toNumber("LEADS_SERVICE_PORT", 8004),
  LOGS_SERVICE_PORT: toNumber("LOGS_SERVICE_PORT", 8005),
  HOSTINGER_SERVICE_PORT: toNumber("HOSTINGER_SERVICE_PORT", 8006),
  PROJECT_SERVICE_PORT: toNumber("PROJECT_SERVICE_PORT", 8007),
  GITHUB_SERVICE_PORT: toNumber("GITHUB_SERVICE_PORT", 8008),
  ROLE_SERVICE_URL: optional("ROLE_SERVICE_URL") ?? `http://localhost:${toNumber("ROLE_SERVICE_PORT", 8001)}`,
  AUTH_SERVICE_URL: optional("AUTH_SERVICE_URL") ?? `http://localhost:${toNumber("AUTH_SERVICE_PORT", 8002)}`,
  USER_SERVICE_URL: optional("USER_SERVICE_URL") ?? `http://localhost:${toNumber("USER_SERVICE_PORT", 8003)}`,
  LEADS_SERVICE_URL: optional("LEADS_SERVICE_URL") ?? `http://localhost:${toNumber("LEADS_SERVICE_PORT", 8004)}`,
  LOGS_SERVICE_URL: optional("LOGS_SERVICE_URL") ?? `http://localhost:${toNumber("LOGS_SERVICE_PORT", 8005)}`,
  HOSTINGER_SERVICE_URL: optional("HOSTINGER_SERVICE_URL") ?? `http://localhost:${toNumber("HOSTINGER_SERVICE_PORT", 8006)}`,
  PROJECT_SERVICE_URL: optional("PROJECT_SERVICE_URL") ?? `http://localhost:${toNumber("PROJECT_SERVICE_PORT", 8007)}`,
  GITHUB_SERVICE_URL: optional("GITHUB_SERVICE_URL") ?? `http://localhost:${toNumber("GITHUB_SERVICE_PORT", 8008)}`,
  HOSTINGER_TOKEN: optional("HOSTINGER_TOKEN"),
  HOSTINGER_API_BASE_URL: optional("HOSTINGER_API_BASE_URL") ?? "https://developers.hostinger.com",
  NODE_ENV: envType,
  DATABASE: required("DATABASE"),
  JWT_SECRET: required("JWT_SECRET"),
  JWT_EXPIRES_IN: optional("JWT_EXPIRES_IN") ?? "1d",
  REFRESH_TOKEN_SECRET: optional("REFRESH_TOKEN_SECRET"),
  REFRESH_TOKEN_EXPIRES_IN: optional("REFRESH_TOKEN_EXPIRES_IN") ?? "7d",
  OTP_EXPIRY_MINUTES: toNumber("OTP_EXPIRY_MINUTES", 5),
  RATE_LIMIT_WINDOW_MS: toNumber("RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
  RATE_LIMIT_MAX: toNumber("RATE_LIMIT_MAX", 100),
  TWILIO_ACCOUNT_SID: optional("TWILIO_ACCOUNT_SID"),
  TWILIO_AUTH_TOKEN: optional("TWILIO_AUTH_TOKEN"),
  TWILIO_PHONE_NUMBER: optional("TWILIO_PHONE_NUMBER"),
  TWILIO_WHATSAPP_NUMBER: optional("TWILIO_WHATSAPP_NUMBER") ?? "whatsapp:+14155238886",
  TWILIO_STATUS_CALLBACK_URL: optional("TWILIO_STATUS_CALLBACK_URL"),
  WHATSAPP_ACCESS_TOKEN: optional("WHATSAPP_ACCESS_TOKEN"),
  WHATSAPP_PHONE_NUMBER_ID: optional("WHATSAPP_PHONE_NUMBER_ID"),
  WHATSAPP_API_VERSION: optional("WHATSAPP_API_VERSION") ?? "v25.0",
  WHATSAPP_DEFAULT_TEMPLATE: optional("WHATSAPP_DEFAULT_TEMPLATE"),
  WHATSAPP_TEMPLATE_LANGUAGE: optional("WHATSAPP_TEMPLATE_LANGUAGE") ?? "en_US",
  SMTP_HOST: optional("SMTP_HOST") ?? "smtp.gmail.com",
  SMTP_PORT: toNumber("SMTP_PORT", 587),
  SMTP_SECURE: process.env.SMTP_SECURE === "true" || process.env.SMTP_PORT === "465",
  SMTP_USER: optional("SMTP_USER"),
  SMTP_PASS: optional("SMTP_PASS")?.replace(/\s+/g, ""),
  SENDER_EMAIL: optional("SENDER_EMAIL") ?? optional("SMTP_USER") ?? "offers@yourbrand.in",
  SENDER_NAME: optional("SENDER_NAME") ?? "Company",
  GITHUB_TOKEN: optional("GITHUB_TOKEN"),
  GITHUB_OWNER: optional("GITHUB_OWNER") ?? "Rstar-1",
  GITHUB_REPO: optional("GITHUB_REPO") ?? "generic_images",
  GITHUB_BRANCH: optional("GITHUB_BRANCH") ?? "main",
  GITHUB_FOLDER: optional("GITHUB_FOLDER") ?? "ashmita",
  GITHUB_API_BASE_URL: optional("GITHUB_API_BASE_URL") ?? "https://api.github.com",
});
