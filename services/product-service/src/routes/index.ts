import { Router } from "express";
import categoryRoutes from "../modules/categories/category.routes";
import productRoutes from "../modules/products/product.routes";

const router = Router();

router.use("/products", productRoutes);
router.use("/categories", categoryRoutes);
router.use("/product-categories", categoryRoutes);

export default router;
