import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const leadsProxy = createProxy(SERVICES.leads.url);
