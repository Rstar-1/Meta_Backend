import type { Server as HttpServer } from "http";
import type { Request } from "express";
import { Server as SocketIOServer } from "socket.io";
import { corsOptions } from "../../../shared/config/cors";
import { ENV } from "../../../shared/config/env";
import { getRealtimeSecret, logger, verifyToken, type RealtimeEmitPayload } from "../../../shared/utils";

const ADMIN_ROLES = new Set(["admin", "dev admin", "dev_admin", "devadmin", "developer", "superadmin", "super admin", "super_admin"]);

let io: SocketIOServer | null = null;

export const isInternalRealtimeRequest = (req: Request): boolean => {
  const token = req.header("x-internal-realtime");
  return Boolean(token && token === getRealtimeSecret());
};

export const initGatewaySocket = (httpServer: HttpServer): SocketIOServer => {
  if (io) return io;

  io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: { origin: corsOptions.origin, credentials: true },
  });

  io.use((socket, next) => {
    const rawAuth =
      (socket.handshake.auth?.token as string | undefined) ||
      (socket.handshake.headers?.authorization as string | undefined) ||
      "";
    const token = rawAuth.startsWith("Bearer ") ? rawAuth.slice(7).trim() : rawAuth.trim();
    const user = token ? verifyToken(token, ENV.JWT_SECRET) : null;
    if (!user?.id) {
      next(new Error("Unauthorized socket connection"));
      return;
    }
    socket.data.userId = String(user.id);
    socket.data.role = String(user.role || "").toLowerCase().trim();
    next();
  });

  io.on("connection", (socket) => {
    const userId = String(socket.data.userId || "");
    const role = String(socket.data.role || "");
    if (userId) socket.join(`user:${userId}`);
    if (role) {
      socket.join(`role:${role}`);
      if (ADMIN_ROLES.has(role) || role.includes("admin")) socket.join("role:admin");
    }
  });

  logger.info("⚡ Gateway Socket.IO server initialized");
  return io;
};

export const broadcastRealtimeEvent = (payload: RealtimeEmitPayload): void => {
  if (!io) return;
  const eventName = payload.event || "realtime:update";
  const rooms = [
    ...(payload.targetUserIds || []).filter(Boolean).map((id) => `user:${String(id).trim()}`),
    ...(payload.targetRoles || []).filter(Boolean).map((r) => `role:${String(r).toLowerCase().trim()}`),
  ];

  if (payload.broadcastAll || rooms.length === 0) {
    io.emit(eventName, payload);
    if (eventName !== "realtime:update") io.emit("realtime:update", payload);
    return;
  }

  io.to(rooms).emit(eventName, payload);
  if (eventName !== "realtime:update") io.to(rooms).emit("realtime:update", payload);
};
