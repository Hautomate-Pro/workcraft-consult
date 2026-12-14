import { Router } from "express";
import {
  forgotPassword,
  getInvitation,
  login,
  logout,
  me,
  register,
  resetPassword,
} from "../controllers/auth.controller";
import { requireAuth } from "../middlewares/auth";
import {
  invitationLookupLimiter,
  loginLimiter,
  passwordResetLimiter,
  registrationLimiter,
} from "../middlewares/rateLimit";

const router = Router();
router.post("/register", registrationLimiter, register);
router.get("/invitations/:token", invitationLookupLimiter, getInvitation);
router.post("/login", loginLimiter, login);
router.post("/forgot-password", passwordResetLimiter, forgotPassword);
router.post("/reset-password", passwordResetLimiter, resetPassword);
router.post("/logout", logout);
router.get("/me", requireAuth, me);

export default router;