import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const logsProxy = createProxy(SERVICES.logs.url);
