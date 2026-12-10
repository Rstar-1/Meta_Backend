import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const notificationProxy = createProxy(SERVICES.notification.url);
