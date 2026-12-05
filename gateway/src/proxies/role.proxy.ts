import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const roleProxy = createProxy(SERVICES.role.url);
