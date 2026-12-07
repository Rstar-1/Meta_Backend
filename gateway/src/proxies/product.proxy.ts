import { SERVICES } from "../config/services.config";
import { createProxy } from "../utils/proxy";

export const productProxy = createProxy(SERVICES.product.url);
