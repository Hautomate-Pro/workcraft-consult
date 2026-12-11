import { Router } from "express";
import {
  postPaystackWebhook,
  postRegistrationCheckout,
  postStripeWebhook,
  postVerifyRegistrationPayment,
} from "../controllers/payment.controller";
import {
  paymentVerificationLimiter,
  registrationLimiter,
} from "../middlewares/rateLimit";

const router = Router();

router.post("/registration-checkout", registrationLimiter, postRegistrationCheckout);
router.post(
  "/registrations/:paymentId/verify",
  paymentVerificationLimiter,
  postVerifyRegistrationPayment
);
router.post("/paystack/webhook", postPaystackWebhook);
router.post("/stripe/webhook", postStripeWebhook);

export default router;
