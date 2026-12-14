import { Router } from "express";
import { PERMISSIONS } from "../../../../../shared/constants";
import { authMiddleware, checkPermission, handleFormData, upload, uploadCsv } from "../../../../../shared/middlewares";
import blogCategoryRoutes from "../blog-categories/blogCategory.routes";
import {
  addReview,
  bulkDeleteBlogs,
  bulkUploadBlogsCsv,
  createBlog,
  deleteBlog,
  deleteReview,
  exportBlogsCsv,
  getBlogById,
  getBlogs,
  updateBlog,
} from "./blog.controller";

const router = Router();

/* /api/blogs/categories is an alias of /api/blog-categories (must be before /:id) */
router.use("/categories", blogCategoryRoutes);

router.get("/", getBlogs);
router.get("/exportcsv", authMiddleware, exportBlogsCsv);
router.post("/", authMiddleware, checkPermission(PERMISSIONS.BLOG_CREATE), upload.single("image"), createBlog);

router.post("/bulk-upload", authMiddleware, checkPermission(PERMISSIONS.BLOG_CREATE), uploadCsv, bulkUploadBlogsCsv);
router.post("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), handleFormData, bulkDeleteBlogs);
router.delete("/bulk-delete", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), handleFormData, bulkDeleteBlogs);

router.post("/:id/reviews", authMiddleware, addReview);
router.delete("/:id/reviews/:reviewId", authMiddleware, checkPermission(PERMISSIONS.BLOG_UPDATE), deleteReview);

router.get("/:id", getBlogById);
router.put("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_UPDATE), upload.single("image"), updateBlog);
router.patch("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_UPDATE), upload.single("image"), updateBlog);
router.delete("/:id", authMiddleware, checkPermission(PERMISSIONS.BLOG_DELETE), deleteBlog);

export default router;
