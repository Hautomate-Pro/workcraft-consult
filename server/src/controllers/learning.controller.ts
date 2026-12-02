import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { getDb, classGroups, cohorts } from "../db";
import { and, eq } from "drizzle-orm";
import {
  createLearningResource,
  createLearningResourceVersion,
  createLearningAnnouncement,
  getLearningAnnouncementRecipients,
  getLearningWorkspace,
  getResourceVersion,
  instructorCanManageClassGroup,
} from "../repositories/learning.repository";
import { sendLearningAnnouncementEmails } from "../services/email.service";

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

const announcementBody = z.object({
  cohortId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(1).max(5000),
  mentionedUserIds: z.array(z.string().uuid()).max(100).default([])
    .transform((ids) => [...new Set(ids)]),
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
