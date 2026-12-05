import morgan from "morgan";
import { accessLogStream } from "../../../shared/utils/logger";

export const loggerMiddleware = morgan("dev");
export const accessLoggerMiddleware = morgan("combined", { stream: accessLogStream });
