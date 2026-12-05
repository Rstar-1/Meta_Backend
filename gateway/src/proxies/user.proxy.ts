import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const userProxy = createProxy(SERVICES.user.url);
