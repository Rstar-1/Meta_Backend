import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const seoProxy = createProxy(SERVICES.seo.url);
