import { Router } from "express";
import blogCategoryRoutes from "../modules/blog-categories/blogCategory.routes";
import blogRoutes from "../modules/blogs/blog.routes";

const router = Router();

router.use("/blogs", blogRoutes);
router.use("/blog-categories", blogCategoryRoutes);

export default router;
