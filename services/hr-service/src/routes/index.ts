import { Router } from "express";
import { createHrRouter } from "../modules/hr/hr.controller";

const router = Router();

router.use("/companies", createHrRouter("companies"));
router.use("/employees", createHrRouter("employees"));
router.use("/candidates", createHrRouter("employees"));

export default router;
