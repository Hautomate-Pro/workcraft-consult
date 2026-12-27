import { Router } from "express";
import adminRoutes from "./admin.routes";
import assessmentRoutes from "./assessment.routes";
import notificationRoutes from "./notification.routes";
import portfolioRoutes from "./portfolio.routes";
import authRoutes from "./auth.routes";
import contactRoutes from "./contact.routes";
import healthRoutes from "./health.routes";
import interestRoutes from "./interest.routes";
import learningRoutes from "./learning.routes";
import paymentRoutes from "./payment.routes";
import { formLimiter } from "../middlewares/rateLimit";

const router = Router();

router.use(healthRoutes);
router.use("/interest", formLimiter, interestRoutes);
router.use("/contact", formLimiter, contactRoutes);
router.use("/auth", authRoutes);
router.use("/payments", paymentRoutes);
router.use("/admin", adminRoutes);
router.use("/learning", learningRoutes);
router.use("/assessments", assessmentRoutes);
router.use("/notifications", notificationRoutes);
router.use("/portfolio", portfolioRoutes);

export default router;
