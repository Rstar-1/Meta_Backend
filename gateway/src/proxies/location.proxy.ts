import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const locationProxy = createProxy(SERVICES.location.url);
