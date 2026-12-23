import { Router } from "express";
import {
  exportInterestCsv,
  getInvitations,
  getRegistrationPayments,
  deleteMembership,
  getInterest,
  getLearningSetup,
  getMessages,
  getUsers,
  updateMessage,
  updateUserState,
  updateUserRole,
  postClassGroup,
  postCohort,
  patchCohortPricing,
  patchCohortStatus,
  postCourse,
  postBulkInvitations,
  patchCourse,
  patchCohort,
  patchClassGroup,
  patchProjectGroup,
  removeClassGroup,
  removeProjectGroup,
  postMoveMembership,
  getAuditEvents,
  postMembership,
  postProjectGroup,
  postInvitation,
  patchInvitationRevoke,
} from "../controllers/admin.controller";
import { requireAuth, requireRole } from "../middlewares/auth";

const router = Router();

router.use(requireAuth, requireRole("admin"));
router.get("/interest", getInterest);
router.get("/interest.csv", exportInterestCsv);
router.get("/messages", getMessages);
router.patch("/messages/:id", updateMessage);
router.get("/users", getUsers);
router.patch("/users/:id/state", updateUserState);
router.patch("/users/:id/role", updateUserRole);
router.get("/invitations", getInvitations);
router.post("/invitations", postInvitation);
router.post("/invitations/bulk", postBulkInvitations);
router.patch("/invitations/:id/revoke", patchInvitationRevoke);
router.get("/payments", getRegistrationPayments);
router.get("/learning-setup", getLearningSetup);
router.post("/courses", postCourse);
router.patch("/courses/:id", patchCourse);
router.patch("/cohorts/:id", patchCohort);
router.patch("/class-groups/:id", patchClassGroup);
router.delete("/class-groups/:id", removeClassGroup);
router.patch("/project-groups/:id", patchProjectGroup);
router.delete("/project-groups/:id", removeProjectGroup);
router.post("/memberships/:id/move", postMoveMembership);
router.get("/audit", getAuditEvents);
router.post("/cohorts", postCohort);
router.patch("/cohorts/:id/pricing", patchCohortPricing);
router.patch("/cohorts/:id/status", patchCohortStatus);
router.post("/cohorts/:id/class-groups", postClassGroup);
router.post("/cohorts/:id/project-groups", postProjectGroup);
router.post("/memberships", postMembership);
router.delete("/memberships/:id", deleteMembership);

export default router;
