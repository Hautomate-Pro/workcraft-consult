import { courseIdForProjectGroup, getRubric } from "../repositories/assessment.repository";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { getDb, classGroups, cohorts } from "../db";
import { and, eq } from "drizzle-orm";
import {
  createLearningResourceUploadSession,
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
  getLearningResourceForDownload,
  getLearningResourceStorageBytes,
  getLearningResourceUploadSession,
  getExpiredLearningResourceUploadSessions,
  deleteLearningResourceUploadSession,
  getResourceByUploadSessionId,
  getClassSession,
  classGroupBelongsToCohort,
  isActiveLearnerInClassGroup,
  instructorCanReviewProjectGroup,
  instructorCanAccessProjectGroup,
  instructorCanManageClassGroup,
  reorderClassGroupResources,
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
  createCourseFileDownloadUrl,
  createCourseFileUploadSignature,
  deleteCourseFile,
  inspectCourseFile,
  isCourseFileStorageConfigured,
  type CloudinaryResourceType,
} from "../services/course-file-storage.service";
import {
  sendLearningAnnouncementEmails,
  sendProjectGroupMessageEmails,
} from "../services/email.service";
import { getProjectGroupParticipants } from "../repositories/notification.repository";
import { notifyUsers, snippet } from "../services/notification.service";

const resourceBody = z.object({
  cohortId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  module: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  kind: z.enum(["document", "slides", "template", "recording", "link"]),
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)).optional(),
  uploadId: z.string().uuid().optional(),
  required: z.boolean().default(false),
  releaseAt: z.string().datetime().optional(),
  published: z.boolean().default(false),
}).superRefine((value, context) => {
  if (Boolean(value.url) === Boolean(value.uploadId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide either a hosted URL or an uploaded file.",
    });
  }
  if (value.uploadId && (value.kind === "recording" || value.kind === "link")) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Recordings and links must use a hosted URL.",
    });
  }
});

const versionBody = z.object({
  url: z.string().url().max(2048).refine((value) => /^https?:\/\//i.test(value)).optional(),
  uploadId: z.string().uuid().optional(),
  changeNote: z.string().trim().max(1000).optional(),
}).superRefine((value, context) => {
  if (Boolean(value.url) === Boolean(value.uploadId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide either a hosted URL or an uploaded file.",
    });
  }
});

const resourceUploadBody = z.object({
  cohortId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  fileName: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().min(1).max(25 * 1024 * 1024),
});

const RESOURCE_FILE_TYPES: Record<
  string,
  { contentType: string; resourceType: CloudinaryResourceType }
> = {
  ".pdf": { contentType: "application/pdf", resourceType: "raw" },
  ".doc": { contentType: "application/msword", resourceType: "raw" },
  ".docx": {
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    resourceType: "raw",
  },
  ".ppt": { contentType: "application/vnd.ms-powerpoint", resourceType: "raw" },
  ".pptx": {
    contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    resourceType: "raw",
  },
  ".xls": { contentType: "application/vnd.ms-excel", resourceType: "raw" },
  ".xlsx": {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    resourceType: "raw",
  },
  ".odt": { contentType: "application/vnd.oasis.opendocument.text", resourceType: "raw" },
  ".odp": {
    contentType: "application/vnd.oasis.opendocument.presentation",
    resourceType: "raw",
  },
  ".ods": {
    contentType: "application/vnd.oasis.opendocument.spreadsheet",
    resourceType: "raw",
  },
  ".csv": { contentType: "text/csv", resourceType: "raw" },
  ".txt": { contentType: "text/plain", resourceType: "raw" },
  ".png": { contentType: "image/png", resourceType: "image" },
  ".jpg": { contentType: "image/jpeg", resourceType: "image" },
  ".jpeg": { contentType: "image/jpeg", resourceType: "image" },
  ".webp": { contentType: "image/webp", resourceType: "image" },
  ".gif": { contentType: "image/gif", resourceType: "image" },
};

const RESOURCE_STORAGE_CAP_BYTES = 8_000_000_000;

function safeResourceFileName(fileName: string) {
  return fileName
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
}

function cloudinaryResourceType(
  value: string | null | undefined
): CloudinaryResourceType | null {
  return value === "raw" || value === "image" ? value : null;
}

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
  rubricId: z.string().uuid().optional().nullable(),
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

export async function createResourceUpload(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = resourceUploadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose an allowed file no larger than 25 MB." });
    return;
  }
  if (!isCourseFileStorageConfigured()) {
    res.status(503).json({ error: "Cloudinary course-file storage is not configured yet." });
    return;
  }

  const actor = res.locals.user;
  const { cohortId, classGroupId, sizeBytes } = parsed.data;
  const fileName = safeResourceFileName(parsed.data.fileName);
  const extension = fileName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
  const fileType = RESOURCE_FILE_TYPES[extension];
  if (!fileName || !fileType) {
    res.status(400).json({
      error: "Upload a PDF, Office/OpenDocument file, CSV/TXT file, or PNG/JPEG/WebP/GIF image.",
    });
    return;
  }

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
      if (!(await classGroupBelongsToCohort(classGroupId, cohortId))) {
        res.status(400).json({ error: "The class group does not belong to this cohort." });
        return;
      }
    }

    if (
      actor.role === "instructor" &&
      (!classGroupId ||
        !(await instructorCanManageClassGroup(actor.id, classGroupId)))
    ) {
      res.status(403).json({ error: "You can only upload resources for assigned class groups." });
      return;
    }

    const now = new Date();
    const expiredSessions = await getExpiredLearningResourceUploadSessions(now);
    for (const expired of expiredSessions) {
      const expiredResourceType = cloudinaryResourceType(expired.storageResourceType);
      if (expired.storageProvider !== "cloudinary" || !expiredResourceType) {
        throw new Error("An expired course-file upload has an unsupported storage provider.");
      }
      await deleteCourseFile(expired.objectKey, expiredResourceType);
      await deleteLearningResourceUploadSession(expired.id);
    }

    if (
      (await getLearningResourceStorageBytes(now)) + sizeBytes >
      RESOURCE_STORAGE_CAP_BYTES
    ) {
      res.status(413).json({
        error: "The 8 GB course file storage limit has been reached. No further uploads can be created.",
      });
      return;
    }

    const uploadId = crypto.randomUUID();
    const objectKey = `course-resources/${uploadId}${
      fileType.resourceType === "raw" ? extension : ""
    }`;
    const signature = createCourseFileUploadSignature(
      objectKey,
      fileType.resourceType
    );
    const session = await createLearningResourceUploadSession({
      id: uploadId,
      objectKey,
      uploadedBy: actor.id,
      storageProvider: "cloudinary",
      storageResourceType: fileType.resourceType,
      cohortId,
      classGroupId: classGroupId ?? null,
      fileName,
      contentType: fileType.contentType,
      sizeBytes,
      expiresAt: new Date(now.getTime() + 55 * 60 * 1000),
    });
    res.status(201).json({ uploadId: session.id, ...signature });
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
  const { cohortId, classGroupId, releaseAt, url, uploadId, ...fields } = parsed.data;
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

    let uploadSession = null;
    if (uploadId) {
      const existing = await getResourceByUploadSessionId(uploadId);
      if (existing) {
        if (existing.authorId !== actor.id && actor.role !== "admin") {
          res.status(404).json({ error: "Upload not found." });
          return;
        }
        res.status(201).json({ resource: existing });
        return;
      }
      uploadSession = await getLearningResourceUploadSession(uploadId, actor.id);
      if (
        !uploadSession ||
        uploadSession.expiresAt <= new Date() ||
        uploadSession.cohortId !== cohortId ||
        uploadSession.classGroupId !== (classGroupId ?? null)
      ) {
        res.status(400).json({ error: "The uploaded file has expired or does not match this class group. Upload it again." });
        return;
      }
      const storageResourceType = cloudinaryResourceType(
        uploadSession.storageResourceType
      );
      if (
        uploadSession.storageProvider !== "cloudinary" ||
        !storageResourceType
      ) {
        res.status(400).json({ error: "This upload uses an unsupported storage provider." });
        return;
      }
      const storedObject = await inspectCourseFile(
        uploadSession.objectKey,
        storageResourceType
      );
      if (
        storedObject.bytes !== uploadSession.sizeBytes ||
        storedObject.public_id !== uploadSession.objectKey ||
        storedObject.resource_type !== storageResourceType ||
        storedObject.type !== "authenticated"
      ) {
        await deleteCourseFile(uploadSession.objectKey, storageResourceType);
        await deleteLearningResourceUploadSession(uploadSession.id);
        res.status(400).json({ error: "The uploaded file could not be verified. Please upload it again." });
        return;
      }
    }

    const resource = await createLearningResource(
      {
        ...fields,
        cohortId,
        classGroupId: classGroupId ?? null,
        description: fields.description ?? null,
        url: url ?? null,
        storageKey: uploadSession?.objectKey ?? null,
        storageProvider: uploadSession?.storageProvider ?? null,
        storageResourceType: uploadSession?.storageResourceType ?? null,
        fileName: uploadSession?.fileName ?? null,
        contentType: uploadSession?.contentType ?? null,
        sizeBytes: uploadSession?.sizeBytes ?? null,
        uploadSessionId: uploadSession?.id ?? null,
        releaseAt: releaseAt ? new Date(releaseAt) : new Date(),
        authorId: actor.id,
      },
      crypto.randomUUID()
    );
    if (uploadSession) {
      await deleteLearningResourceUploadSession(uploadSession.id);
    }
    res.status(201).json({ resource });
  } catch (error) {
    next(error);
  }
}

export async function downloadResource(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Resource not found." });
    return;
  }
  try {
    const actor = res.locals.user;
    const resource = await getLearningResourceForDownload(
      id.data,
      actor.id,
      actor.role
    );
    if (!resource || !resource.storageKey || !resource.fileName || !resource.contentType) {
      res.status(404).json({ error: "This file is not available to your account." });
      return;
    }
    const storageResourceType = cloudinaryResourceType(
      resource.storageResourceType ?? ""
    );
    if (resource.storageProvider !== "cloudinary" || !storageResourceType) {
      res.status(503).json({ error: "This file's storage provider is not available." });
      return;
    }
    const downloadUrl = await createCourseFileDownloadUrl(
      resource.storageKey,
      storageResourceType,
      resource.fileName,
      // ?inline=1 lets the course player show the file in the page instead of saving it.
      req.query.inline !== "1"
    );
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, downloadUrl);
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
    if (
      parsed.data.uploadId &&
      (previous.kind === "recording" || previous.kind === "link")
    ) {
      res.status(400).json({ error: "Recordings and links must use a hosted URL." });
      return;
    }
    let asset: {
      url: string | null;
      storageKey?: string | null;
      storageProvider?: "cloudinary" | "r2" | null;
      storageResourceType?: string | null;
      fileName?: string | null;
      contentType?: string | null;
      sizeBytes?: number | null;
      uploadSessionId?: string | null;
    } = { url: parsed.data.url ?? null };
    if (parsed.data.uploadId) {
      const existing = await getResourceByUploadSessionId(parsed.data.uploadId);
      if (existing) {
        if (
          existing.authorId !== actor.id ||
          existing.resourceKey !== previous.resourceKey
        ) {
          res.status(404).json({ error: "Upload not found." });
          return;
        }
        res.status(201).json({ resource: existing });
        return;
      }
      const uploadSession = await getLearningResourceUploadSession(
        parsed.data.uploadId,
        actor.id
      );
      if (
        !uploadSession ||
        uploadSession.expiresAt <= new Date() ||
        uploadSession.cohortId !== previous.cohortId ||
        uploadSession.classGroupId !== previous.classGroupId
      ) {
        res.status(400).json({ error: "The uploaded file has expired or does not match this resource. Upload it again." });
        return;
      }
      const storageResourceType = cloudinaryResourceType(
        uploadSession.storageResourceType
      );
      if (
        uploadSession.storageProvider !== "cloudinary" ||
        !storageResourceType
      ) {
        res.status(400).json({ error: "This upload uses an unsupported storage provider." });
        return;
      }
      const storedObject = await inspectCourseFile(
        uploadSession.objectKey,
        storageResourceType
      );
      if (
        storedObject.bytes !== uploadSession.sizeBytes ||
        storedObject.public_id !== uploadSession.objectKey ||
        storedObject.resource_type !== storageResourceType ||
        storedObject.type !== "authenticated"
      ) {
        await deleteCourseFile(uploadSession.objectKey, storageResourceType);
        await deleteLearningResourceUploadSession(uploadSession.id);
        res.status(400).json({ error: "The uploaded file could not be verified. Please upload it again." });
        return;
      }
      asset = {
        url: null,
        storageKey: uploadSession.objectKey,
        storageProvider: uploadSession.storageProvider,
        storageResourceType: uploadSession.storageResourceType,
        fileName: uploadSession.fileName,
        contentType: uploadSession.contentType,
        sizeBytes: uploadSession.sizeBytes,
        uploadSessionId: uploadSession.id,
      };
    }
    const resource = await createLearningResourceVersion(
      { ...previous, authorId: actor.id },
      parsed.data.changeNote,
      asset
    );
    if (parsed.data.uploadId) {
      await deleteLearningResourceUploadSession(parsed.data.uploadId);
    }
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

    const announcementRecipients = recipients.filter((recipient) => recipient.userId !== actor.id);
    await notifyUsers(
      announcementRecipients.filter((r) => mentionedUserIds.includes(r.userId)).map((r) => r.userId),
      { type: "mention", title: `You were mentioned: ${announcement.title}`, body: snippet(announcement.body), link: "/dashboard", refKey: announcement.id }
    );
    await notifyUsers(
      announcementRecipients.filter((r) => !mentionedUserIds.includes(r.userId)).map((r) => r.userId),
      { type: "announcement", title: announcement.title, body: snippet(announcement.body), link: "/dashboard", refKey: announcement.id }
    );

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
    const participants = await getProjectGroupParticipants(projectGroupId);
    await notifyUsers(participants.staffIds, {
      type: "deliverable_submitted",
      title: `Deliverable submitted: ${deliverable.title}`,
      body: `${participants.groupName} · ${milestone.title}`,
      link: "/instructor/projects",
      refKey: `${deliverable.id}:${deliverable.version}`,
    });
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
    const mentionedIds = new Set(parsed.data.mentionedUserIds);
    await notifyUsers(
      notificationRecipients.filter((r) => mentionedIds.has(r.userId)).map((r) => r.userId),
      { type: "mention", title: `${actor.fullName} mentioned you`, body: snippet(message.body), link: "/dashboard", refKey: message.id }
    );
    await notifyUsers(
      notificationRecipients.filter((r) => !mentionedIds.has(r.userId)).map((r) => r.userId),
      { type: "group_message", title: "New message in your project group", body: `${actor.fullName}: ${snippet(message.body, 120)}`, link: "/dashboard", refKey: projectGroupId.data, refresh: true }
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
    const participants = await getProjectGroupParticipants(reviewed.projectGroupId);
    await notifyUsers(participants.learnerIds, {
      type: "deliverable_reviewed",
      title: reviewed.status === "accepted" ? "Deliverable accepted" : "Changes requested on your deliverable",
      body: `${participants.groupName} · ${reviewed.title}`,
      link: "/dashboard",
      refKey: reviewed.id,
      refresh: true,
    });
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
    const { projectGroupId, dueAt, rubricId, ...fields } = parsed.data;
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
    if (rubricId) {
      const rubric = await getRubric(rubricId);
      if (
        !rubric ||
        rubric.archivedAt ||
        rubric.courseId !== (await courseIdForProjectGroup(projectGroupId))
      ) {
        res.status(400).json({ error: "Choose a rubric from this project's course." });
        return;
      }
    }
    const milestone = await createProjectMilestone({
      projectGroupId,
      rubricId: rubricId ?? null,
      title: fields.title,
      description: fields.description ?? null,
      dueAt: dueAt ? new Date(dueAt) : null,
      createdBy: res.locals.user.id,
    });
    const participants = await getProjectGroupParticipants(projectGroupId);
    await notifyUsers(participants.learnerIds, {
      type: "milestone_created",
      title: `New milestone: ${milestone.title}`,
      body: milestone.dueAt ? `${participants.groupName} · due ${milestone.dueAt.toUTCString()}` : participants.groupName,
      link: "/dashboard",
      refKey: milestone.id,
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

const reorderBody = z.object({
  classGroupId: z.string().uuid(),
  resourceKeys: z.array(z.string().uuid()).max(500),
});

export async function reorderResources(req: Request, res: Response, next: NextFunction) {
  const parsed = reorderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please check the lesson order and try again." });
    return;
  }
  try {
    const actor = res.locals.user;
    if (
      actor.role === "instructor" &&
      !(await instructorCanManageClassGroup(actor.id, parsed.data.classGroupId))
    ) {
      res.status(403).json({ error: "You can only manage resources for assigned class groups." });
      return;
    }
    const result = await reorderClassGroupResources({ ...parsed.data, actorId: actor.id });
    if (!result.ok) {
      res.status(409).json({ error: "The lesson list changed. Refresh the page and try again." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}
