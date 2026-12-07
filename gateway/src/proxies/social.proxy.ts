import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const socialProxy = createProxy(SERVICES.social.url);
