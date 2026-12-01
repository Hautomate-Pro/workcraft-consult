import { Router } from "express";
import { getInvitation, login, logout, me, register } from "../controllers/auth.controller";
import { requireAuth } from "../middlewares/auth";
import {
  invitationLookupLimiter,
  loginLimiter,
  registrationLimiter,
} from "../middlewares/rateLimit";

const router = Router();
router.post("/register", registrationLimiter, register);
router.get("/invitations/:token", invitationLookupLimiter, getInvitation);
router.post("/login", loginLimiter, login);
router.post("/logout", logout);
router.get("/me", requireAuth, me);

export default router;