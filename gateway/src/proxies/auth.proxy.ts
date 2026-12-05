import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const authProxy = createProxy(SERVICES.auth.url);
