import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const accountProxy = createProxy(SERVICES.account.url);
