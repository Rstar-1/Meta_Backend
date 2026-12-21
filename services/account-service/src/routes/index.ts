import { Router } from "express";
import { createAccountRouter } from "../modules/account/account.controller";

const router = Router();

router.use("/companies", createAccountRouter("companies"));
router.use("/transactions", createAccountRouter("transactions"));
router.use("/invoices", createAccountRouter("invoices"));

export default router;
