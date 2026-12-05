import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes";
import leadRoutes from "../modules/leads/lead.routes";
import roleRoutes from "../modules/roles/role.routes";
import userRoutes from "../modules/users/user.routes";

const router = Router();

/* Accounts */
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/roles", roleRoutes);

/* Leads */
router.use("/leads", leadRoutes);

export default router;

