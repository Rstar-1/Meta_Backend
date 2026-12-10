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
  SOCIAL_POST_CREATED: "social.post_created",
  SOCIAL_POST_APPROVED: "social.post_approved",
  SOCIAL_POST_PUBLISHED: "social.post_published",
  SOCIAL_POST_DELETED: "social.post_deleted",
  BLOG_CREATED: "blog.created",
  BLOG_UPDATED: "blog.updated",
  BLOG_DELETED: "blog.deleted",
  BLOG_CATEGORY_CREATED: "blog_category.created",
  BLOG_CATEGORY_UPDATED: "blog_category.updated",
  BLOG_CATEGORY_DELETED: "blog_category.deleted",
  PRODUCT_CREATED: "product.created",
  PRODUCT_UPDATED: "product.updated",
  PRODUCT_DELETED: "product.deleted",
  CATEGORY_CREATED: "category.created",
  CATEGORY_UPDATED: "category.updated",
  CATEGORY_DELETED: "category.deleted",
  SEO_CREATED: "seo.created",
  SEO_UPDATED: "seo.updated",
  SEO_DELETED: "seo.deleted",
  LOCATION_CREATED: "location.created",
  LOCATION_UPDATED: "location.updated",
  LOCATION_DELETED: "location.deleted",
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
