import { Router } from "express";
import {
  archiveRubricHandler,
  createRubricHandler,
  getDeliverableAssessment,
  gradebookHandler,
  listRubricsHandler,
  saveDeliverableAssessment,
  updateRubricHandler,
} from "../controllers/assessment.controller";
import { requireAuth, requireRole } from "../middlewares/auth";

const router = Router();

router.use(requireAuth);
router.get("/gradebook", gradebookHandler);
router.get("/rubrics", listRubricsHandler);
router.post("/rubrics", requireRole("admin"), createRubricHandler);
router.put("/rubrics/:id", requireRole("admin"), updateRubricHandler);
router.patch("/rubrics/:id/archive", requireRole("admin"), archiveRubricHandler);
router.get("/deliverables/:id", getDeliverableAssessment);
router.put("/deliverables/:id", saveDeliverableAssessment);

export default router;
