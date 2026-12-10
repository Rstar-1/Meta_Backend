import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const schedulerProxy = createProxy(SERVICES.scheduler.url);
