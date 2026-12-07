import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const projectProxy = createProxy(SERVICES.project.url);
