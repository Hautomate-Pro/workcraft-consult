import { Router } from "express";
import { getNotifications, readAllNotifications, readNotification } from "../controllers/notification.controller";
import { requireAuth } from "../middlewares/auth";

const router = Router();

router.use(requireAuth);
router.get("/", getNotifications);
router.post("/read-all", readAllNotifications);
router.post("/:id/read", readNotification);

export default router;
