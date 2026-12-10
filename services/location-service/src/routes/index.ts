import { Router } from "express";
import locationRoutes from "../modules/locations/location.routes";

const router = Router();

router.use("/locations", locationRoutes);

export default router;
