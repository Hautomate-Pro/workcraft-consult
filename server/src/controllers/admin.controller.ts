import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { cohorts, courses, getDb } from "../db";
import {
  classGroupUsage,
  createClassGroup,
  deleteClassGroup,
  deleteProjectGroup,
  listAuditEvents,
  moveProjectMembership,
  projectGroupUsage,
  updateClassGroupName,
  updateCohortDetails,
  updateCourseDetails,
  updateProjectGroupDetails,
  createCohort,
  createCourse,
  updateCohortPricing,
  createMembership,
  createProjectGroup,
  listLearningSetup,
  listInterest,
  listMessages,
  listUsers,
  revokeMembership,
  setUserRole,
  setUserAccountState,
  setCohortStatus,
  setMessageStatus,
} from "../repositories/admin.repository";
import {
  createInvitation,
  findActiveInvitationEmails,
  listInvitations,
  revokeInvitation,
} from "../repositories/invitation.repository";
import { auditEvents } from "../db";
import { listRegistrationPayments } from "../repositories/registration-payment.repository";
import { sendAccountStateEmail, sendInvitationEmail } from "../services/email.service";

const statusBody = z.object({ status: z.enum(["new", "read", "replied"]) });
const idParam = z.string().uuid();
const accountStateBody = z.object({
  accountState: z.enum(["pending", "active", "suspended", "rejected"]),
  reason: z
    .string()
    .trim()
    .min(3, "A reason is required.")
    .max(1000, "The reason is too long."),
});
const courseBody = z.object({
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().max(2000).optional(),
});
const cohortBody = z.object({
  courseId: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  timezone: z.string().trim().min(1).max(80),
  paymentProvider: z.enum(["paystack", "stripe"]),
  tuitionAmount: z.number().positive().max(21_474_836.47, "Tuition amount exceeds the supported range.")
    .refine((value) => Number.isSafeInteger(Math.round(value * 100))),
});
const cohortPricingBody = z.object({
  paymentProvider: z.enum(["paystack", "stripe"]),
  tuitionAmount: z.number().positive().max(21_474_836.47, "Tuition amount exceeds the supported range.")
    .refine((value) => Number.isSafeInteger(Math.round(value * 100))),
  reason: z.string().trim().min(3).max(1000),
});
const cohortStatusBody = z.object({
  status: z.enum(["active", "completed", "archived"]),
  reason: z.string().trim().min(3).max(1000),
});
const groupBody = z.object({
  name: z.string().trim().min(2).max(120),
  brief: z.string().trim().max(4000).optional(),
});
const membershipBody = z
  .object({
    userId: z.string().uuid(),
    cohortId: z.string().uuid(),
    classGroupId: z.string().uuid().optional(),
    projectGroupId: z.string().uuid().optional(),
    role: z.enum(["learner", "trainer", "assessor", "supervisor"]),
    reason: z.string().trim().min(3).max(1000),
  })
  .refine((value) => Boolean(value.classGroupId) !== Boolean(value.projectGroupId));
const revokeMembershipBody = z.object({
  reason: z.string().trim().min(3).max(1000),
});
const userRoleBody = z.object({
  role: z.enum(["learner", "instructor", "admin"]),
  reason: z.string().trim().min(3).max(1000),
});
const invitationBody = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  cohortId: z.string().uuid(),
});
const invitationRevokeBody = z.object({
  reason: z.string().trim().min(3).max(1000),
});

// Quotes every cell and neutralises spreadsheet formulas (=, +, -, @) in user-supplied text.
// Phone-style values such as "+234 800 000 0000" are left as they are.
function csvCell(value: unknown): string {
  let s = String(value ?? "");
  const looksLikeNumber = /^[+-][\d\s().-]+$/.test(s);
  if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !looksLikeNumber)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function getInterest(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ items: await listInterest() });
  } catch (err) {
    next(err);
  }
}

export async function getMessages(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ items: await listMessages() });
  } catch (err) {
    next(err);
  }
}

export async function updateMessage(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const body = statusBody.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "Invalid request." });
    return;
  }
  try {
    const found = await setMessageStatus(id.data, body.data.status);
    if (!found) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function exportInterestCsv(_req: Request, res: Response, next: NextFunction) {
  try {
    const rows = await listInterest();
    const header = [
      "Full name",
      "Email",
      "Phone",
      "Location",
      "Current role",
      "Programme",
      "Note",
      "Consent",
      "Registered at",
    ];
    const lines = [
      header,
      ...rows.map((r) => [
        r.fullName,
        r.email,
        r.phone,
        r.location,
        r.currentRole,
        r.programme,
        r.note,
        r.consent ? "yes" : "no",
        r.createdAt.toISOString(),
      ]),
    ].map((cols) => cols.map(csvCell).join(","));

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="workcraft-interest-${date}.csv"`);
    res.send("\uFEFF" + lines.join("\r\n") + "\r\n");
  } catch (err) {
    next(err);
  }
}

export async function getUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ items: await listUsers() });
  } catch (err) {
    next(err);
  }
}

export async function updateUserState(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const body = accountStateBody.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "Invalid request." });
    return;
  }

  try {
    const actorId = res.locals.user.id as string;
    const updated = await setUserAccountState(
      actorId,
      id.data,
      body.data.accountState,
      body.data.reason
    );
    if (!updated) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    let notificationStatus: "sent" | "not_configured" | "failed" | "not_applicable" =
      "not_applicable";
    if (
      updated.previousState !== updated.accountState &&
      updated.accountState !== "pending"
    ) {
      try {
        const delivery = await sendAccountStateEmail({
          email: updated.email,
          fullName: updated.fullName,
          accountState: updated.accountState,
        });
        notificationStatus = delivery.status;
      } catch (error) {
        console.error("Account status email delivery failed.", error);
        notificationStatus = "failed";
      }
    }

    const notificationMessage =
      notificationStatus === "sent"
        ? "Account updated and notification email sent."
        : notificationStatus === "not_configured"
          ? "Account updated, but email is not configured. Please notify the user manually."
          : notificationStatus === "failed"
            ? "Account updated, but the notification email failed. Please notify the user manually."
            : "Account updated; no notification email was needed.";
    res.json({ ok: true, notificationStatus, notificationMessage });
  } catch (err) {
    next(err);
  }
}

export async function getLearningSetup(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await listLearningSetup());
  } catch (error) {
    next(error);
  }
}

export async function postCourse(req: Request, res: Response, next: NextFunction) {
  const parsed = courseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a valid course title and URL slug." });
    return;
  }
  try {
    const course = await createCourse(res.locals.user.id, parsed.data);
    res.status(201).json({ course });
  } catch (error) {
    next(error);
  }
}

export async function postCohort(req: Request, res: Response, next: NextFunction) {
  const parsed = cohortBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide valid cohort details." });
    return;
  }
  const startDate = new Date(parsed.data.startDate);
  const endDate = new Date(parsed.data.endDate);
  if (endDate <= startDate) {
    res.status(400).json({ error: "The cohort end date must be after its start date." });
    return;
  }
  try {
    const [course] = await getDb()
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, parsed.data.courseId))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    const { paymentProvider, tuitionAmount, ...cohortFields } = parsed.data;
    const cohort = await createCohort(res.locals.user.id, {
      ...cohortFields,
      startDate,
      endDate,
      paymentProvider,
      currency: paymentProvider === "paystack" ? "NGN" : "GBP",
      tuitionAmountMinor: Math.round(tuitionAmount * 100),
    });
    res.status(201).json({ cohort });
  } catch (error) {
    next(error);
  }
}

export async function patchCohortPricing(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = cohortPricingBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Provide a valid payment provider, tuition amount, and reason." });
    return;
  }
  try {
    const { paymentProvider, tuitionAmount, reason } = parsed.data;
    const updated = await updateCohortPricing(res.locals.user.id, id.data, {
      paymentProvider,
      currency: paymentProvider === "paystack" ? "NGN" : "GBP",
      tuitionAmountMinor: Math.round(tuitionAmount * 100),
      reason,
    });
    if (!updated) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function patchCohortStatus(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = cohortStatusBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Provide a valid cohort status and reason." });
    return;
  }
  try {
    const result = await setCohortStatus(
      res.locals.user.id,
      id.data,
      parsed.data.status,
      parsed.data.reason
    );
    if (result === "not_found") {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }
    if (result === "invalid_transition") {
      res.status(409).json({
        error: "Cohorts can only move from draft to active, active to completed, and completed to archived.",
      });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function postClassGroup(req: Request, res: Response, next: NextFunction) {
  const cohortId = idParam.safeParse(req.params.id);
  const parsed = groupBody.pick({ name: true }).safeParse(req.body);
  if (!cohortId.success || !parsed.success) {
    res.status(400).json({ error: "Please provide a valid class group name." });
    return;
  }
  try {
    const [cohort] = await getDb()
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(eq(cohorts.id, cohortId.data))
      .limit(1);
    if (!cohort) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }
    const group = await createClassGroup(res.locals.user.id, cohortId.data, parsed.data.name);
    res.status(201).json({ group });
  } catch (error) {
    next(error);
  }
}

export async function postProjectGroup(req: Request, res: Response, next: NextFunction) {
  const cohortId = idParam.safeParse(req.params.id);
  const parsed = groupBody.safeParse(req.body);
  if (!cohortId.success || !parsed.success) {
    res.status(400).json({ error: "Please provide valid project group details." });
    return;
  }
  try {
    const [cohort] = await getDb()
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(eq(cohorts.id, cohortId.data))
      .limit(1);
    if (!cohort) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }
    const group = await createProjectGroup(
      res.locals.user.id,
      cohortId.data,
      parsed.data.name,
      parsed.data.brief
    );
    res.status(201).json({ group });
  } catch (error) {
    next(error);
  }
}

export async function postMembership(req: Request, res: Response, next: NextFunction) {
  const parsed = membershipBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a valid group assignment and reason." });
    return;
  }
  try {
    const result = await createMembership(res.locals.user.id, parsed.data);
    if ("error" in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ membership: result.membership });
  } catch (error) {
    next(error);
  }
}

export async function deleteMembership(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = revokeMembershipBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "A valid membership and reason are required." });
    return;
  }
  try {
    const revoked = await revokeMembership(res.locals.user.id, id.data, parsed.data.reason);
    if (!revoked) {
      res.status(404).json({ error: "Active assignment not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function updateUserRole(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = userRoleBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "A valid account role and reason are required." });
    return;
  }
  try {
    const result = await setUserRole(
      res.locals.user.id,
      id.data,
      parsed.data.role,
      parsed.data.reason
    );
    if (!result) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if ("error" in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function getInvitations(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ items: await listInvitations() });
  } catch (error) {
    next(error);
  }
}

export async function getRegistrationPayments(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ items: await listRegistrationPayments() });
  } catch (error) {
    next(error);
  }
}

export async function postInvitation(req: Request, res: Response, next: NextFunction) {
  const parsed = invitationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid email address and configured cohort." });
    return;
  }
  try {
    const result = await createInvitation(
      res.locals.user.id,
      parsed.data.email,
      parsed.data.cohortId
    );
    if ("error" in result) {
      const message =
        result.error === "account_exists"
          ? "An account already exists for that email."
          : result.error === "cohort_payment_not_configured"
            ? "Configure tuition and a payment provider for this cohort before inviting learners."
            : result.error === "payment_in_progress"
              ? "A payment is already in progress for this email. Wait for it to finish before sending another invitation."
              : "An active invitation already exists. Please try again.";
      res.status(409).json({ error: message });
      return;
    }
    let deliveryStatus: "sent" | "not_configured" | "failed";
    try {
      const delivery = await sendInvitationEmail({
        email: result.invitation.email,
        token: result.token,
        expiresAt: result.invitation.expiresAt,
        cohortName: result.invitation.cohortName,
        courseTitle: result.invitation.courseTitle,
        amountMinor: result.invitation.amountMinor,
        currency: result.invitation.currency,
        paymentProvider: result.invitation.paymentProvider,
      });
      deliveryStatus = delivery.status;
    } catch (error) {
      console.error("Invitation email delivery failed.", error);
      deliveryStatus = "failed";
    }

    const deliveryMessage =
      deliveryStatus === "sent"
        ? "Invitation email sent."
        : deliveryStatus === "not_configured"
          ? "Email delivery is not configured; copy and share the invitation link manually."
          : "Invitation created, but the email could not be sent. Copy and share the invitation link manually.";
    res.status(201).json({ ...result, deliveryStatus, deliveryMessage });
  } catch (error) {
    next(error);
  }
}

export async function patchInvitationRevoke(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = invitationRevokeBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "A valid invitation and reason are required." });
    return;
  }
  try {
    const revoked = await revokeInvitation(res.locals.user.id, id.data, parsed.data.reason);
    if (revoked === "payment_in_progress") {
      res.status(409).json({
        error: "This invitation has an active checkout. Wait for it to finish before revoking the invitation.",
      });
      return;
    }
    if (revoked === "not_found") {
      res.status(404).json({ error: "Invitation not found or already used." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

const courseUpdateBody = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
});
const cohortUpdateBody = z
  .object({
    name: z.string().trim().min(2).max(160),
    startDate: z.string().datetime(),
    endDate: z.string().datetime(),
    timezone: z.string().trim().min(1).max(80),
  })
  .refine((value) => new Date(value.endDate) > new Date(value.startDate), "The end date must be after the start date.");
const moveMembershipBody = z.object({
  projectGroupId: z.string().uuid(),
  reason: z.string().trim().min(3).max(1000),
});

export async function patchCourse(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = courseUpdateBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Provide a valid course title." });
    return;
  }
  try {
    const ok = await updateCourseDetails(res.locals.user.id, id.data, {
      title: parsed.data.title,
      description: parsed.data.description || null,
    });
    if (!ok) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function patchCohort(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = cohortUpdateBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Provide a cohort name, a timezone, and an end date after the start date." });
    return;
  }
  try {
    const ok = await updateCohortDetails(res.locals.user.id, id.data, {
      name: parsed.data.name,
      startDate: new Date(parsed.data.startDate),
      endDate: new Date(parsed.data.endDate),
      timezone: parsed.data.timezone,
    });
    if (!ok) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function patchClassGroup(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = groupBody.pick({ name: true }).safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Please provide a valid class group name." });
    return;
  }
  try {
    if (!(await updateClassGroupName(res.locals.user.id, id.data, parsed.data.name))) {
      res.status(404).json({ error: "Class group not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function patchProjectGroup(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = groupBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Please provide valid project group details." });
    return;
  }
  try {
    if (
      !(await updateProjectGroupDetails(res.locals.user.id, id.data, {
        name: parsed.data.name,
        brief: parsed.data.brief || null,
      }))
    ) {
      res.status(404).json({ error: "Project group not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function removeClassGroup(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid class group." });
    return;
  }
  try {
    const usage = await classGroupUsage(id.data);
    if (usage.length > 0) {
      res.status(409).json({ error: `This class group still has ${usage.join(", ")}. Remove those first, or rename the group instead.` });
      return;
    }
    if (!(await deleteClassGroup(res.locals.user.id, id.data))) {
      res.status(404).json({ error: "Class group not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function removeProjectGroup(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid project group." });
    return;
  }
  try {
    const usage = await projectGroupUsage(id.data);
    if (usage.length > 0) {
      res.status(409).json({ error: `This project group still has ${usage.join(", ")}. Remove those first, or rename the group instead.` });
      return;
    }
    if (!(await deleteProjectGroup(res.locals.user.id, id.data))) {
      res.status(404).json({ error: "Project group not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function postMoveMembership(req: Request, res: Response, next: NextFunction) {
  const id = idParam.safeParse(req.params.id);
  const parsed = moveMembershipBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Choose a project group and give a reason." });
    return;
  }
  try {
    const result = await moveProjectMembership(res.locals.user.id, id.data, parsed.data.projectGroupId, parsed.data.reason);
    if ("error" in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function getAuditEvents(req: Request, res: Response, next: NextFunction) {
  try {
    const before = typeof req.query.before === "string" ? new Date(req.query.before) : undefined;
    const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? "50"), 10) || 50, 1), 200);
    const events = await listAuditEvents({
      limit,
      before: before && !Number.isNaN(before.getTime()) ? before : undefined,
      entityType: typeof req.query.entityType === "string" && req.query.entityType ? req.query.entityType.slice(0, 60) : undefined,
      actionPrefix: typeof req.query.action === "string" && req.query.action ? req.query.action.slice(0, 60) : undefined,
    });
    res.json({ events });
  } catch (error) {
    next(error);
  }
}

const BULK_LIMIT = 25;
const bulkInvitationBody = z.object({
  cohortId: z.string().uuid(),
  emails: z.array(z.string().max(320)).min(1).max(BULK_LIMIT),
});

type BulkRow = {
  email: string;
  status: "invited" | "skipped" | "invalid" | "failed";
  message: string;
  deliveryStatus?: "sent" | "not_configured" | "failed";
  token?: string;
};

/** Invites several learners to one priced cohort. Send at most 25 per request. */
export async function postBulkInvitations(req: Request, res: Response, next: NextFunction) {
  const parsed = bulkInvitationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `Choose a cohort and send between 1 and ${BULK_LIMIT} email addresses at a time.` });
    return;
  }
  try {
    const rows: BulkRow[] = [];
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const raw of parsed.data.emails) {
      const email = raw.trim().toLowerCase();
      if (!email) continue;
      if (!z.string().email().max(254).safeParse(email).success) {
        rows.push({ email: raw.trim().slice(0, 80), status: "invalid", message: "Not a valid email address." });
      } else if (seen.has(email)) {
        rows.push({ email, status: "skipped", message: "Listed more than once." });
      } else {
        seen.add(email);
        valid.push(email);
      }
    }
    const active = await findActiveInvitationEmails(valid);
    for (const email of valid) {
      const expires = active.get(email);
      if (expires) {
        rows.push({ email, status: "skipped", message: `Already has an active invitation (expires ${expires.toUTCString()}).` });
        continue;
      }
      const result = await createInvitation(res.locals.user.id, email, parsed.data.cohortId);
      if ("error" in result) {
        const message =
          result.error === "account_exists"
            ? "An account already exists for this email."
            : result.error === "cohort_payment_not_configured"
              ? "This cohort has no tuition or payment provider configured."
              : result.error === "payment_in_progress"
                ? "A payment is already in progress for this email."
                : "An active invitation already exists.";
        rows.push({ email, status: result.error === "cohort_payment_not_configured" ? "failed" : "skipped", message });
        continue;
      }
      let deliveryStatus: "sent" | "not_configured" | "failed";
      try {
        const delivery = await sendInvitationEmail({
          email: result.invitation.email,
          token: result.token,
          expiresAt: result.invitation.expiresAt,
          cohortName: result.invitation.cohortName,
          courseTitle: result.invitation.courseTitle,
          amountMinor: result.invitation.amountMinor,
          currency: result.invitation.currency,
          paymentProvider: result.invitation.paymentProvider,
        });
        deliveryStatus = delivery.status;
      } catch (error) {
        console.error("Bulk invitation email failed.", error);
        deliveryStatus = "failed";
      }
      rows.push({
        email,
        status: "invited",
        message:
          deliveryStatus === "sent"
            ? "Invitation emailed."
            : "Invitation created but not emailed. Share the link manually.",
        deliveryStatus,
        // The raw link is only handed back when the email did not go out.
        ...(deliveryStatus === "sent" ? {} : { token: result.token }),
      });
    }
    const count = (status: BulkRow["status"]) => rows.filter((row) => row.status === status).length;
    await getDb().insert(auditEvents).values({
      actorId: res.locals.user.id,
      action: "invitation.bulk_import",
      entityType: "cohort",
      entityId: parsed.data.cohortId,
      metadata: { invited: count("invited"), skipped: count("skipped"), invalid: count("invalid"), failed: count("failed") },
    });
    res.json({ results: rows });
  } catch (error) {
    next(error);
  }
}
