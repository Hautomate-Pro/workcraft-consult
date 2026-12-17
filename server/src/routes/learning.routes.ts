import { Router } from "express";
import {
  createResource,
  createResourceUpload,
  createResourceVersion,
  reorderResources,
  downloadResource,
  postClassSession,
  patchClassSessionAttendance,
  createAnnouncement,
  createProjectSubmission,
  createGroupDeliverable,
  createMilestone,
  getWorkspace,
  getProjectGroupDiscussion,
  getPublicLearnerPortfolio,
  postProjectGroupMessage,
  saveLearnerPortfolioEntry,
  updateMilestoneProgress,
  updateLearningResourceProgress,
  reviewProjectSubmissionController,
  reviewGroupDeliverableController,
} from "../controllers/learning.controller";
import { requireAuth } from "../middlewares/auth";

const router = Router();

router.get("/portfolio/:learnerId", getPublicLearnerPortfolio);
router.use(requireAuth);
router.get("/workspace", getWorkspace);
router.get("/project-groups/:id/messages", getProjectGroupDiscussion);
router.post("/project-groups/:id/messages", postProjectGroupMessage);
router.post("/project-submissions", createProjectSubmission);
router.patch("/project-submissions/:id/review", reviewProjectSubmissionController);
router.post("/group-deliverables", createGroupDeliverable);
router.patch("/group-deliverables/:id/review", reviewGroupDeliverableController);
router.post("/project-milestones", createMilestone);
router.patch("/project-milestones/:id/progress", updateMilestoneProgress);
router.patch("/resources/:id/progress", updateLearningResourceProgress);
router.get("/resources/:id/download", downloadResource);
router.post("/class-sessions", postClassSession);
router.patch(
  "/class-sessions/:id/attendance/:learnerId",
  patchClassSessionAttendance
);
router.put("/portfolio/:submissionId", saveLearnerPortfolioEntry);
router.post("/resources/uploads", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createResourceUpload);
router.post("/resources", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createResource);
router.put("/resources/order", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, reorderResources);
router.post("/resources/:id/versions", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createResourceVersion);
router.post("/announcements", (req, res, next) => {
  if (res.locals.user?.role !== "admin" && res.locals.user?.role !== "instructor") {
    res.status(403).json({ error: "You do not have access to this." });
    return;
  }
  next();
}, createAnnouncement);

export default router;
