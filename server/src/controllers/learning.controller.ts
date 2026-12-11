import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { getDb, classGroups, cohorts } from "../db";
import { and, eq } from "drizzle-orm";
import {
  createLearningResource,
  createLearningResourceVersion,
  createClassSession,
  createProjectMilestone,
  createLearningAnnouncement,
  createProjectGroupMessage as saveProjectGroupMessage,
  getGroupDeliverable,
  getGroupDeliverableForMilestone,
  getLearningAnnouncementRecipients,
  getLearningWorkspace,
  getProjectGroupMessages as fetchProjectGroupMessages,
  getProjectGroupRecipients,
  getProjectSubmission,
  getProjectSubmissionForLearner,
  getPublicPortfolio as fetchPublicPortfolio,
  getResourceVersion,
  getClassSession,
  classGroupBelongsToCohort,
  isActiveLearnerInClassGroup,
  instructorCanReviewProjectGroup,
  instructorCanAccessProjectGroup,
  instructorCanManageClassGroup,
  learnerCanSubmitProject,
  getProjectMilestone,
  updateProjectMilestoneProgress,
  reviewProjectSubmission as saveProjectReview,
  reviewGroupDeliverable as saveGroupDeliverableReview,
  saveGroupDeliverable,
  saveProjectSubmission,
  savePortfolioEntry,
  setLearningResourceProgress,
  saveClassSessionAttendance,
} from "../repositories/learning.repository";
import {
  sendLearningAnnouncementEmails,
  sendProjectGroupMessageEmails,
} from "../services/email.service";

const resourceBody = z.object({
  cohortId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  module: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  kind: z.enum(["document", "slides", "template", "recording", "link"]),
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)),
  required: z.boolean().default(false),
  releaseAt: z.string().datetime().optional(),
  published: z.boolean().default(false),
});

const versionBody = z.object({
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)),
  changeNote: z.string().trim().max(1000).optional(),
});

const learningResourceProgressBody = z.object({
  completed: z.boolean(),
});

const classSessionBody = z
  .object({
    cohortId: z.string().uuid(),
    classGroupId: z.string().uuid(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).optional(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    meetingUrl: z
      .string()
      .trim()
      .url()
      .max(2048)
      .refine((value) => /^https?:\/\//i.test(value))
      .optional(),
    location: z.string().trim().max(300).optional(),
  })
  .refine(
    (value) => Boolean(value.meetingUrl || value.location),
    { message: "Provide a meeting link or a location for learners." }
  )
  .refine(
    (value) => new Date(value.endsAt).getTime() > new Date(value.startsAt).getTime(),
    { message: "The session end time must be after its start time." }
  );

const sessionAttendanceBody = z.object({
  status: z.enum(["present", "absent", "excused"]).nullable(),
});

const announcementBody = z.object({
  cohortId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(1).max(5000),
  mentionedUserIds: z.array(z.string().uuid()).max(100).default([])
    .transform((ids) => [...new Set(ids)]),
});

const projectSubmissionBody = z.object({
  projectGroupId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(1).max(5000),
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)),
});

const projectGroupMessageBody = z.object({
  body: z.string().trim().min(1).max(2000),
  mentionedUserIds: z.array(z.string().uuid()).max(100).default([])
    .transform((ids) => [...new Set(ids)]),
});

const projectReviewBody = z
  .object({
    status: z.enum(["revision_requested", "approved"]),
    feedback: z.string().trim().max(5000).optional(),
  })
  .refine(
    (value) => value.status !== "revision_requested" || Boolean(value.feedback),
    { message: "Feedback is required when requesting a revision." }
  );

const groupDeliverableBody = z.object({
  projectGroupId: z.string().uuid(),
  milestoneId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(1).max(5000),
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)),
});

const groupDeliverableReviewBody = z
  .object({
    status: z.enum(["changes_requested", "accepted"]),
    feedback: z.string().trim().max(5000).optional(),
  })
  .refine(
    (value) => value.status !== "changes_requested" || Boolean(value.feedback),
    { message: "Feedback is required when requesting changes." }
  );

const milestoneBody = z.object({
  projectGroupId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  dueAt: z.string().datetime().optional().nullable(),
});

const milestoneProgressBody = z.object({
  status: z.enum(["not_started", "in_progress", "completed"]),
  note: z.string().trim().max(2000).optional(),
});

const portfolioEntryBody = z.object({
  reflection: z.string().trim().min(1).max(5000),
  evidenceUrl: z.string().url().max(2048)
    .refine((value) => /^https?:\/\//i.test(value))
    .optional(),
  isPublic: z.boolean(),
});

export async function getWorkspace(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({
      workspace: await getLearningWorkspace(
        res.locals.user.id,
        res.locals.user.role
      ),
    });
  } catch (error) {
    next(error);
  }
}

export async function createResource(req: Request, res: Response, next: NextFunction) {
  const parsed = resourceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please check the resource details and try again." });
    return;
  }

  const actor = res.locals.user;
  const { cohortId, classGroupId, releaseAt, ...fields } = parsed.data;
  try {
    const [cohort] = await getDb()
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(eq(cohorts.id, cohortId))
      .limit(1);
    if (!cohort) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }

    if (classGroupId) {
      const [group] = await getDb()
        .select({ id: classGroups.id })
        .from(classGroups)
        .where(and(eq(classGroups.id, classGroupId), eq(classGroups.cohortId, cohortId)))
        .limit(1);
      if (!group) {
        res.status(400).json({ error: "The class group does not belong to this cohort." });
        return;
      }
    }

    if (actor.role === "instructor") {
      if (
        !classGroupId ||
        !(await instructorCanManageClassGroup(actor.id, classGroupId))
      ) {
        res.status(403).json({ error: "You can only manage resources for assigned class groups." });
        return;
      }
    }

    const resource = await createLearningResource(
      {
        ...fields,
        cohortId,
        classGroupId: classGroupId ?? null,
        description: fields.description ?? null,
        releaseAt: releaseAt ? new Date(releaseAt) : new Date(),
        authorId: actor.id,
      },
      crypto.randomUUID()
    );
    res.status(201).json({ resource });
  } catch (error) {
    next(error);
  }
}

export async function createResourceVersion(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = versionBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Please check the resource version details and try again." });
    return;
  }

  try {
    const previous = await getResourceVersion(id.data);
    if (!previous) {
      res.status(404).json({ error: "Resource not found." });
      return;
    }
    const actor = res.locals.user;
    if (
      actor.role === "instructor" &&
      (!previous.classGroupId ||
        !(await instructorCanManageClassGroup(actor.id, previous.classGroupId)))
    ) {
      res.status(403).json({ error: "You can only manage resources for assigned class groups." });
      return;
    }
    const resource = await createLearningResourceVersion(
      { ...previous, authorId: actor.id },
      parsed.data.changeNote,
      parsed.data.url
    );
    res.status(201).json({ resource });
  } catch (error) {
    next(error);
  }
}

export async function updateLearningResourceProgress(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "learner") {
    res.status(403).json({ error: "Only learners can update their lesson progress." });
    return;
  }
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = learningResourceProgressBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Choose whether this resource is complete." });
    return;
  }
  try {
    const progress = await setLearningResourceProgress(
      res.locals.user.id,
      id.data,
      parsed.data.completed
    );
    if (!progress) {
      res.status(404).json({ error: "This resource is not available in your assigned cohort." });
      return;
    }
    res.json({ progress });
  } catch (error) {
    next(error);
  }
}

export async function postClassSession(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "instructor") {
    res.status(403).json({ error: "Only instructors can schedule class sessions." });
    return;
  }
  const parsed = classSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Please check the class session details.",
    });
    return;
  }
  try {
    if (
      !(await classGroupBelongsToCohort(
        parsed.data.classGroupId,
        parsed.data.cohortId
      ))
    ) {
      res.status(400).json({ error: "Select a class group in the chosen cohort." });
      return;
    }
    if (
      !(await instructorCanManageClassGroup(
        res.locals.user.id,
        parsed.data.classGroupId
      ))
    ) {
      res.status(403).json({ error: "You can only schedule sessions for assigned class groups." });
      return;
    }
    const session = await createClassSession({
      cohortId: parsed.data.cohortId,
      classGroupId: parsed.data.classGroupId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      startsAt: new Date(parsed.data.startsAt),
      endsAt: new Date(parsed.data.endsAt),
      meetingUrl: parsed.data.meetingUrl || null,
      location: parsed.data.location || null,
      createdBy: res.locals.user.id,
    });
    res.status(201).json({ session });
  } catch (error) {
    next(error);
  }
}

export async function patchClassSessionAttendance(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "instructor") {
    res.status(403).json({ error: "Only instructors can record attendance." });
    return;
  }
  const sessionId = z.string().uuid().safeParse(req.params.id);
  const learnerId = z.string().uuid().safeParse(req.params.learnerId);
  const parsed = sessionAttendanceBody.safeParse(req.body);
  if (!sessionId.success || !learnerId.success || !parsed.success) {
    res.status(400).json({ error: "Provide a valid session, learner, and attendance status." });
    return;
  }
  try {
    const session = await getClassSession(sessionId.data);
    if (!session) {
      res.status(404).json({ error: "Class session not found." });
      return;
    }
    if (session.endsAt > new Date()) {
      res.status(409).json({ error: "Attendance can be recorded after the session has ended." });
      return;
    }
    if (
      !(await instructorCanManageClassGroup(
        res.locals.user.id,
        session.classGroupId
      ))
    ) {
      res.status(403).json({ error: "You can only record attendance for assigned class groups." });
      return;
    }
    if (
      !(await isActiveLearnerInClassGroup(
        learnerId.data,
        session.classGroupId
      ))
    ) {
      res.status(404).json({ error: "Active learner not found in this class group." });
      return;
    }
    const attendance = await saveClassSessionAttendance({
      sessionId: session.id,
      learnerId: learnerId.data,
      status: parsed.data.status,
      markedBy: res.locals.user.id,
    });
    res.json({ attendance });
  } catch (error) {
    next(error);
  }
}

export async function createAnnouncement(req: Request, res: Response, next: NextFunction) {
  const parsed = announcementBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a valid announcement title and message." });
    return;
  }

  const actor = res.locals.user;
  const { cohortId, classGroupId, mentionedUserIds, ...fields } = parsed.data;
  try {
    const [cohort] = await getDb()
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(eq(cohorts.id, cohortId))
      .limit(1);
    if (!cohort) {
      res.status(404).json({ error: "Cohort not found." });
      return;
    }

    if (classGroupId) {
      const [group] = await getDb()
        .select({ id: classGroups.id })
        .from(classGroups)
        .where(and(eq(classGroups.id, classGroupId), eq(classGroups.cohortId, cohortId)))
        .limit(1);
      if (!group) {
        res.status(400).json({ error: "The class group does not belong to this cohort." });
        return;
      }
    }

    if (actor.role === "instructor") {
      if (
        !classGroupId ||
        !(await instructorCanManageClassGroup(actor.id, classGroupId))
      ) {
        res.status(403).json({ error: "You can only publish announcements to assigned class groups." });
        return;
      }
    }

    const recipients = await getLearningAnnouncementRecipients(
      cohortId,
      classGroupId ?? null
    );
    const recipientIds = new Set(recipients.map((recipient) => recipient.userId));
    if (mentionedUserIds.some((userId) => !recipientIds.has(userId))) {
      res.status(400).json({
        error: "You can only mention active learners assigned to the selected audience.",
      });
      return;
    }

    const announcement = await createLearningAnnouncement({
      ...fields,
      cohortId,
      classGroupId: classGroupId ?? null,
      mentionedUserIds,
      authorId: actor.id,
    });

    let notificationStatus: "sent" | "not_configured" | "failed" | "no_recipients";
    const recipientCount = recipients.length;
    const mentionedCount = mentionedUserIds.length;
    try {
      if (recipientCount === 0) {
        notificationStatus = "no_recipients";
      } else {
        const delivery = await sendLearningAnnouncementEmails({
          announcementId: announcement.id,
          title: announcement.title,
          body: announcement.body,
          recipients: recipients.map((recipient) => ({
            email: recipient.email,
            mentioned: mentionedUserIds.includes(recipient.userId),
          })),
        });
        notificationStatus = delivery.status;
      }
    } catch (error) {
      console.error("Announcement email delivery failed.", error);
      notificationStatus = "failed";
    }

    const notificationMessage =
      notificationStatus === "sent"
        ? `Announcement published and emailed to ${recipientCount} learner${recipientCount === 1 ? "" : "s"}${mentionedCount ? `, including ${mentionedCount} personal mention${mentionedCount === 1 ? "" : "s"}` : ""}.`
        : notificationStatus === "not_configured"
          ? "Announcement published, but email is not configured. Learners can still read it in their workspace."
          : notificationStatus === "failed"
            ? "Announcement published, but one or more email batches failed. Some learners may already have received the email; all can read it in their workspace."
            : "Announcement published; no active learners are assigned to that audience.";
    res.status(201).json({
      announcement,
      notificationStatus,
      notificationMessage,
      recipientCount,
      mentionedCount,
    });
  } catch (error) {
    next(error);
  }
}

export async function createProjectSubmission(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "learner") {
    res.status(403).json({ error: "Only learners can submit project work." });
    return;
  }
  const parsed = projectSubmissionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a title, summary and valid project link." });
    return;
  }

  const learnerId = res.locals.user.id;
  try {
    const { projectGroupId, ...fields } = parsed.data;
    if (!(await learnerCanSubmitProject(learnerId, projectGroupId))) {
      res.status(403).json({ error: "You are not assigned to this project group." });
      return;
    }

    const existing = await getProjectSubmissionForLearner(projectGroupId, learnerId);
    if (existing?.status === "approved") {
      res.status(409).json({
        error: "This submission has been approved. Contact your instructor if it needs to be reopened.",
      });
      return;
    }

    const submission = await saveProjectSubmission({
      ...fields,
      projectGroupId,
      learnerId,
    });
    res.status(201).json({ submission });
  } catch (error) {
    next(error);
  }
}

export async function createGroupDeliverable(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "learner") {
    res.status(403).json({ error: "Only learners can submit group deliverables." });
    return;
  }
  const parsed = groupDeliverableBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a title, summary and valid deliverable link." });
    return;
  }
  try {
    const learnerId = res.locals.user.id;
    const { projectGroupId, milestoneId, ...fields } = parsed.data;
    if (!(await learnerCanSubmitProject(learnerId, projectGroupId))) {
      res.status(403).json({ error: "You are not assigned to this project group." });
      return;
    }
    const milestone = await getProjectMilestone(milestoneId);
    if (!milestone || milestone.projectGroupId !== projectGroupId) {
      res.status(404).json({ error: "Milestone not found for this project group." });
      return;
    }
    if (milestone.dueAt && milestone.dueAt.getTime() <= Date.now()) {
      res.status(409).json({ error: "The deadline for this milestone has passed." });
      return;
    }
    const existing = await getGroupDeliverableForMilestone(projectGroupId, milestoneId);
    if (existing?.status === "accepted") {
      res.status(409).json({
        error: "This group deliverable was accepted and can no longer be changed.",
      });
      return;
    }
    const deliverable = await saveGroupDeliverable({
      ...fields,
      projectGroupId,
      milestoneId,
      learnerId,
    });
    if (!deliverable) {
      res.status(409).json({
        error: "This group deliverable was accepted and can no longer be changed.",
      });
      return;
    }
    res.status(201).json({ deliverable });
  } catch (error) {
    next(error);
  }
}

async function canAccessProjectGroup(userId: string, role: string, projectGroupId: string) {
  if (role === "learner") {
    return learnerCanSubmitProject(userId, projectGroupId);
  }
  if (role === "instructor") {
    return instructorCanAccessProjectGroup(userId, projectGroupId);
  }
  return false;
}

export async function getProjectGroupDiscussion(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const projectGroupId = z.string().uuid().safeParse(req.params.id);
  if (!projectGroupId.success) {
    res.status(400).json({ error: "Please provide a valid project group." });
    return;
  }
  try {
    if (
      !(await canAccessProjectGroup(
        res.locals.user.id,
        res.locals.user.role,
        projectGroupId.data
      ))
    ) {
      res.status(403).json({ error: "You are not assigned to this project group." });
      return;
    }
    const [messages, recipients] = await Promise.all([
      fetchProjectGroupMessages(projectGroupId.data),
      getProjectGroupRecipients(projectGroupId.data),
    ]);
    res.json({
      messages,
      members: recipients.map(({ userId, fullName }) => ({ userId, fullName })),
    });
  } catch (error) {
    next(error);
  }
}

export async function postProjectGroupMessage(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const projectGroupId = z.string().uuid().safeParse(req.params.id);
  const parsed = projectGroupMessageBody.safeParse(req.body);
  if (!projectGroupId.success || !parsed.success) {
    res.status(400).json({ error: "Write a message of up to 2,000 characters." });
    return;
  }
  try {
    const actor = res.locals.user;
    if (
      !(await canAccessProjectGroup(actor.id, actor.role, projectGroupId.data))
    ) {
      res.status(403).json({ error: "You are not assigned to this project group." });
      return;
    }
    const recipients = await getProjectGroupRecipients(projectGroupId.data);
    const recipientIds = new Set(recipients.map((recipient) => recipient.userId));
    if (parsed.data.mentionedUserIds.some((userId) => !recipientIds.has(userId))) {
      res.status(400).json({
        error: "You can only mention active members of this project group.",
      });
      return;
    }

    const message = await saveProjectGroupMessage({
      projectGroupId: projectGroupId.data,
      authorId: actor.id,
      body: parsed.data.body,
      mentionedUserIds: parsed.data.mentionedUserIds,
    });
    const notificationRecipients = recipients.filter(
      (recipient) =>
        recipient.userId !== actor.id ||
        parsed.data.mentionedUserIds.includes(actor.id)
    );
    let notificationStatus: "sent" | "not_configured" | "failed" | "no_recipients";
    try {
      notificationStatus =
        notificationRecipients.length === 0
          ? "no_recipients"
          : (await sendProjectGroupMessageEmails({
              messageId: message.id,
              authorName: actor.fullName,
              body: message.body,
              recipients: notificationRecipients.map((recipient) => ({
                email: recipient.email,
                mentioned: parsed.data.mentionedUserIds.includes(recipient.userId),
              })),
            })).status;
    } catch (error) {
      console.error("Project group message email delivery failed.", error);
      notificationStatus = "failed";
    }
    const notificationMessage =
      notificationStatus === "sent"
        ? `Message sent and emailed to ${notificationRecipients.length} group member${notificationRecipients.length === 1 ? "" : "s"}.`
        : notificationStatus === "not_configured"
          ? "Message sent, but email is not configured."
          : notificationStatus === "failed"
            ? "Message sent, but email delivery failed. Group members can still read it in their workspace."
            : "Message sent; no other active group members are assigned.";
    res.status(201).json({
      message: { ...message, authorName: actor.fullName },
      notificationStatus,
      notificationMessage,
    });
  } catch (error) {
    next(error);
  }
}

export async function reviewProjectSubmissionController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "instructor") {
    res.status(403).json({ error: "Only assigned instructors can review project work." });
    return;
  }
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = projectReviewBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({
      error: "Choose an outcome and provide feedback when requesting a revision.",
    });
    return;
  }

  const reviewerId = res.locals.user.id;
  try {
    const submission = await getProjectSubmission(id.data);
    if (!submission) {
      res.status(404).json({ error: "Project submission not found." });
      return;
    }
    if (
      !(await instructorCanReviewProjectGroup(
        reviewerId,
        submission.projectGroupId
      ))
    ) {
      res.status(403).json({
        error: "You can only review submissions for project groups assigned to you.",
      });
      return;
    }

    const reviewed = await saveProjectReview({
      id: submission.id,
      reviewerId,
      status: parsed.data.status,
      feedback: parsed.data.feedback || null,
    });
    if (!reviewed) {
      res.status(404).json({ error: "Project submission not found." });
      return;
    }
    res.json({ submission: reviewed });
  } catch (error) {
    next(error);
  }
}

export async function reviewGroupDeliverableController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "instructor") {
    res.status(403).json({ error: "Only assigned instructors can review group deliverables." });
    return;
  }
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = groupDeliverableReviewBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({
      error: "Choose an outcome and provide feedback when requesting changes.",
    });
    return;
  }
  try {
    const deliverable = await getGroupDeliverable(id.data);
    if (!deliverable) {
      res.status(404).json({ error: "Group deliverable not found." });
      return;
    }
    if (
      !(await instructorCanReviewProjectGroup(
        res.locals.user.id,
        deliverable.projectGroupId
      ))
    ) {
      res.status(403).json({
        error: "You can only review deliverables for project groups assigned to you.",
      });
      return;
    }
    const reviewed = await saveGroupDeliverableReview({
      id: deliverable.id,
      reviewerId: res.locals.user.id,
      status: parsed.data.status,
      feedback: parsed.data.feedback || null,
    });
    if (!reviewed) {
      res.status(409).json({ error: "This accepted deliverable can no longer be changed." });
      return;
    }
    res.json({ deliverable: reviewed });
  } catch (error) {
    next(error);
  }
}

export async function createMilestone(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "instructor") {
    res.status(403).json({ error: "Only assigned instructors can create project milestones." });
    return;
  }
  const parsed = milestoneBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a valid milestone title and details." });
    return;
  }
  try {
    const { projectGroupId, dueAt, ...fields } = parsed.data;
    if (
      !(await instructorCanReviewProjectGroup(
        res.locals.user.id,
        projectGroupId
      ))
    ) {
      res.status(403).json({
        error: "You can only create milestones for project groups assigned to you.",
      });
      return;
    }
    const milestone = await createProjectMilestone({
      projectGroupId,
      title: fields.title,
      description: fields.description ?? null,
      dueAt: dueAt ? new Date(dueAt) : null,
      createdBy: res.locals.user.id,
    });
    res.status(201).json({ milestone });
  } catch (error) {
    next(error);
  }
}

export async function updateMilestoneProgress(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "learner") {
    res.status(403).json({ error: "Only learners can update milestone progress." });
    return;
  }
  const milestoneId = z.string().uuid().safeParse(req.params.id);
  const parsed = milestoneProgressBody.safeParse(req.body);
  if (!milestoneId.success || !parsed.success) {
    res.status(400).json({ error: "Please provide a valid milestone status." });
    return;
  }
  try {
    const milestone = await getProjectMilestone(milestoneId.data);
    if (!milestone) {
      res.status(404).json({ error: "Milestone not found." });
      return;
    }
    if (
      !(await learnerCanSubmitProject(res.locals.user.id, milestone.projectGroupId))
    ) {
      res.status(403).json({ error: "You are not assigned to this project group." });
      return;
    }
    const progress = await updateProjectMilestoneProgress({
      milestoneId: milestone.id,
      learnerId: res.locals.user.id,
      status: parsed.data.status,
      note: parsed.data.note ?? null,
    });
    res.json({ progress });
  } catch (error) {
    next(error);
  }
}

export async function saveLearnerPortfolioEntry(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.locals.user.role !== "learner") {
    res.status(403).json({ error: "Only learners can manage portfolio entries." });
    return;
  }
  const submissionId = z.string().uuid().safeParse(req.params.submissionId);
  const parsed = portfolioEntryBody.safeParse(req.body);
  if (!submissionId.success || !parsed.success) {
    res.status(400).json({ error: "Please provide a reflection and valid portfolio visibility settings." });
    return;
  }
  try {
    const submission = await getProjectSubmission(submissionId.data);
    if (!submission || submission.learnerId !== res.locals.user.id) {
      res.status(404).json({ error: "Approved project submission not found." });
      return;
    }
    if (submission.status !== "approved") {
      res.status(409).json({ error: "Only approved project work can be added to your portfolio." });
      return;
    }
    const entry = await savePortfolioEntry({
      submissionId: submission.id,
      learnerId: res.locals.user.id,
      reflection: parsed.data.reflection,
      evidenceUrl: parsed.data.evidenceUrl ?? null,
      isPublic: parsed.data.isPublic,
    });
    res.json({ entry });
  } catch (error) {
    next(error);
  }
}

export async function getPublicLearnerPortfolio(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const learnerId = z.string().uuid().safeParse(req.params.learnerId);
  if (!learnerId.success) {
    res.status(404).json({ error: "Portfolio not found." });
    return;
  }
  try {
    const portfolio = await fetchPublicPortfolio(learnerId.data);
    if (!portfolio) {
      res.status(404).json({ error: "This portfolio is not available." });
      return;
    }
    res.json({ portfolio });
  } catch (error) {
    next(error);
  }
}
