import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const cmsProxy = createProxy(SERVICES.cms.url);
