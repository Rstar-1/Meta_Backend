import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const hostingerProxy = createProxy(SERVICES.hostinger.url);
