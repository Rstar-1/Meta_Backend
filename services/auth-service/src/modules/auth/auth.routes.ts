import { Router } from "express";
import { authMiddleware, optionalAuth, upload } from "../../../../../shared/middlewares";
import {
  forgotPassword,
  login,
  logout,
  register,
  resetPassword,
  test,
  verifyForgotPasswordOtp,
  verifyOtp,
} from "./auth.controller";

const router = Router();

router.post(
  "/register",
  optionalAuth,
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCard", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  register
);
router.post("/verify-otp", verifyOtp);
router.post("/login", login);
router.post("/logout", authMiddleware, logout);

router.post("/forgot-password", forgotPassword);
router.post("/verify-forgot-otp", verifyForgotPasswordOtp);
router.post("/verify-forgot-password-otp", verifyForgotPasswordOtp);
router.post("/reset-password", optionalAuth, resetPassword);

router.get("/test", test);

export default router;
