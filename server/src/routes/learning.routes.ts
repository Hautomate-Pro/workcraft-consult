import { Router } from "express";
import {
  createResource,
  createResourceVersion,
  getWorkspace,
} from "../controllers/learning.controller";
import { requireAuth } from "../middlewares/auth";

const router = Router();

router.use(requireAuth);
router.get("/workspace", getWorkspace);
router.post("/resources", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createResource);
router.post("/resources/:id/versions", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createResourceVersion);

export default router;
