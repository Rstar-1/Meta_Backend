import { Router } from "express";
import categoryRoutes from "../modules/categories/category.routes";
import productRoutes from "../modules/products/product.routes";
import reviewRoutes from "../modules/reviews/review.routes";

const router = Router();

router.use("/products", productRoutes);
router.use("/categories", categoryRoutes);
router.use("/product-categories", categoryRoutes);
router.use("/reviews", reviewRoutes);

export default router;
