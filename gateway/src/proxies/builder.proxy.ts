import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const builderProxy = createProxy(SERVICES.builder.url);
