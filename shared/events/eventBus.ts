import { EventEmitter } from "events";
import { logger } from "../utils/logger";

export const DOMAIN_EVENTS = {
  AUTH_REGISTERED: "auth.registered",
  AUTH_OTP_VERIFIED: "auth.otp_verified",
  AUTH_LOGGED_IN: "auth.logged_in",
  AUTH_PASSWORD_RESET: "auth.password_reset",
  USER_CREATED: "user.created",
  USER_UPDATED: "user.updated",
  USER_DELETED: "user.deleted",
  ROLE_CREATED: "role.created",
  ROLE_UPDATED: "role.updated",
  ROLE_DELETED: "role.deleted",
  LEAD_CREATED: "lead.created",
  LEAD_UPDATED: "lead.updated",
  LEAD_DELETED: "lead.deleted",
  PROJECT_CREATED: "project.created",
  PROJECT_UPDATED: "project.updated",
  PROJECT_DELETED: "project.deleted",
} as const;

export type DomainEventName = (typeof DOMAIN_EVENTS)[keyof typeof DOMAIN_EVENTS];

export interface DomainEventPayload {
  event: DomainEventName;
  timestamp: string;
  entityId?: string;
  actorId?: string;
  metadata?: Record<string, unknown>;
}

class DomainEventBus extends EventEmitter {
  public publish(event: DomainEventName, data: Omit<DomainEventPayload, "event" | "timestamp"> = {}): void {
    const payload: DomainEventPayload = {
      event,
      timestamp: new Date().toISOString(),
      ...data,
    };
    this.emit(event, payload);
  }
}

export const eventBus = new DomainEventBus();

let listenersRegistered = false;

/** Registers default audit listeners for auth, user, role, and lead lifecycle events. */
export const registerDomainEventListeners = (): void => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  for (const eventName of Object.values(DOMAIN_EVENTS)) {
    eventBus.on(eventName, (payload: DomainEventPayload) => {
      logger.info(`EVENT [${payload.event}] entity=${payload.entityId ?? "n/a"}`);
    });
  }
};
