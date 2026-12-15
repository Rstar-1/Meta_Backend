import crypto from "crypto";
import { ENV } from "../config/env";

export interface RealtimeEmitPayload {
  event?: string;
  entityType?: string;
  action?: string;
  targetUserIds?: string[];
  targetRoles?: string[];
  broadcastAll?: boolean;
  data?: Record<string, unknown>;
}

export const getRealtimeSecret = (): string =>
  crypto.createHmac("sha256", ENV.JWT_SECRET).update("meta-internal-realtime").digest("hex");

export const emitRealtimeEvent = async (payload: RealtimeEmitPayload): Promise<void> => {
  if (process.env.NODE_ENV === "test" || process.env.DISABLE_REALTIME === "1") return;
  const gatewayUrl = process.env.GATEWAY_URL || `http://127.0.0.1:${ENV.GATEWAY_PORT}`;
  try {
    await fetch(`${gatewayUrl}/internal/realtime/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-realtime": getRealtimeSecret(),
      },
      body: JSON.stringify({ event: "realtime:update", ...payload }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* ignore transient gateway offline errors during startup/tests */
  }
};
