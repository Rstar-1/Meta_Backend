import express from "express";

import routes from "./routes/index.js";
import { requestId } from "./middlewares/requestId.middleware.js";
import { loggerMiddleware } from "./middlewares/logger.middleware.js";
import { middleware, utils } from "../../shared/index.js";

const app = express();

utils.configureApp(app);

app.use((req, res, next) => {
  //   console.log(`[GATEWAY] incoming ${req.method} ${req.originalUrl} payload: ${JSON.stringify(req.body)}`);
  next();
});

app.set("trust proxy", 1);

/* middleware order */
app.use(requestId);
app.use(loggerMiddleware);
app.use(middleware.rateLimiter);

import path from "path";
import fs from "fs";

const getUploadDir = () => {
  let current = process.cwd();
  while (current && current !== path.parse(current).root) {
    if (fs.existsSync(path.join(current, "services")) && fs.existsSync(path.join(current, "shared"))) {
      const rootUploads = path.join(current, "uploads");
      if (!fs.existsSync(rootUploads)) fs.mkdirSync(rootUploads, { recursive: true });
      return rootUploads;
    }
    current = path.dirname(current);
  }
  const fallback = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  return fallback;
};

const uploadDir = getUploadDir();
app.use("/uploads", express.static(uploadDir));
app.use("/uploads", express.static(path.join(uploadDir, "../services/user-service/uploads")));
app.use("/uploads", express.static(path.join(uploadDir, "../services/product-service/uploads")));
app.use("/uploads", express.static(path.join(uploadDir, "../services/blog-service/uploads")));
app.use("/uploads", express.static(path.join(uploadDir, "../services/cms-service/uploads")));

/* routes */
app.use("/", routes);

export default app;