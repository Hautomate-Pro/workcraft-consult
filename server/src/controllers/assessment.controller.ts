import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  courseExists,
  courseIdForProjectGroup,
  createRubric,
  getDeliverableAssessmentContext,
  getGradebook,
  getRubric,
  listRubrics,
  rubricHasAssessments,
  saveAssessment,
  setRubricArchived,
  updateRubric,
} from "../repositories/assessment.repository";
import { instructorCanReviewProjectGroup, reviewGroupDeliverable } from "../repositories/learning.repository";
import { getProjectGroupParticipants } from "../repositories/notification.repository";
import { notifyUsers } from "../services/notification.service";

const criterion = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(500).optional().nullable(),
  maxPoints: z.number().int().min(1).max(100),
});

const rubricBody = z.object({
  courseId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().nullable(),
  criteria: z.array(criterion).min(1).max(20),
});

const rubricUpdateBody = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().nullable(),
  criteria: z.array(criterion).min(1).max(20).optional(),
});

const assessmentBody = z.object({
  status: z.enum(["changes_requested", "accepted"]),
  scores: z
    .array(
      z.object({
        criterionId: z.string().uuid(),
        points: z.number().int().min(0).max(100),
        comment: z.string().trim().max(1000).optional().nullable(),
      })
    )
    .min(1)
    .max(20),
  groupFeedback: z.string().trim().max(5000).optional().nullable(),
  learnerFeedback: z
    .array(z.object({ learnerId: z.string().uuid(), message: z.string().trim().min(1).max(3000) }))
    .max(100)
    .default([]),
});

const uuid = z.string().uuid();

export async function listRubricsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = res.locals.user;
    if (user.role === "admin") {
      const courseId = uuid.safeParse(req.query.courseId);
      res.json({
        rubrics: await listRubrics({
          courseId: courseId.success ? courseId.data : undefined,
          includeArchived: req.query.includeArchived === "1",
        }),
      });
      return;
    }
    if (user.role !== "instructor") {
      res.status(403).json({ error: "You do not have access to this." });
      return;
    }
    // Instructors pick a rubric for one of their project groups, so list that group's course only.
    const groupId = uuid.safeParse(req.query.projectGroupId);
    if (!groupId.success || !(await instructorCanReviewProjectGroup(user.id, groupId.data))) {
      res.status(403).json({ error: "You can only view rubrics for project groups assigned to you." });
      return;
    }
    const courseId = await courseIdForProjectGroup(groupId.data);
    res.json({ rubrics: courseId ? await listRubrics({ courseId }) : [] });
  } catch (error) {
    next(error);
  }
}

export async function createRubricHandler(req: Request, res: Response, next: NextFunction) {
  const parsed = rubricBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Give the rubric a name and 1 to 20 criteria, each with 1 to 100 points." });
    return;
  }
  try {
    if (!(await courseExists(parsed.data.courseId))) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    const rubric = await createRubric({
      ...parsed.data,
      description: parsed.data.description || null,
      createdBy: res.locals.user.id,
    });
    res.status(201).json({ rubric });
  } catch (error) {
    next(error);
  }
}

export async function updateRubricHandler(req: Request, res: Response, next: NextFunction) {
  const id = uuid.safeParse(req.params.id);
  const parsed = rubricUpdateBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Please check the rubric details." });
    return;
  }
  try {
    if (!(await getRubric(id.data))) {
      res.status(404).json({ error: "Rubric not found." });
      return;
    }
    if (parsed.data.criteria && (await rubricHasAssessments(id.data))) {
      res.status(409).json({
        error: "Scores already use this rubric, so its criteria can no longer change. Create a new rubric instead.",
      });
      return;
    }
    const rubric = await updateRubric({
      id: id.data,
      name: parsed.data.name,
      description: parsed.data.description || null,
      criteria: parsed.data.criteria,
      actorId: res.locals.user.id,
    });
    res.json({ rubric });
  } catch (error) {
    next(error);
  }
}

export async function archiveRubricHandler(req: Request, res: Response, next: NextFunction) {
  const id = uuid.safeParse(req.params.id);
  const archived = z.object({ archived: z.boolean() }).safeParse(req.body);
  if (!id.success || !archived.success) {
    res.status(400).json({ error: "Invalid request." });
    return;
  }
  try {
    if (!(await getRubric(id.data))) {
      res.status(404).json({ error: "Rubric not found." });
      return;
    }
    res.json({ rubric: await setRubricArchived(id.data, archived.data.archived, res.locals.user.id) });
  } catch (error) {
    next(error);
  }
}

export async function getDeliverableAssessment(req: Request, res: Response, next: NextFunction) {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid deliverable." });
    return;
  }
  try {
    const user = res.locals.user;
    const context = await getDeliverableAssessmentContext(id.data);
    if (!context) {
      res.status(404).json({ error: "Group deliverable not found." });
      return;
    }
    if (
      user.role === "instructor" &&
      !(await instructorCanReviewProjectGroup(user.id, context.deliverable.projectGroupId))
    ) {
      res.status(403).json({ error: "You can only view deliverables for project groups assigned to you." });
      return;
    }
    if (user.role === "learner") {
      res.status(403).json({ error: "You do not have access to this." });
      return;
    }
    res.json({
      rubric: context.rubric,
      assessment: context.assessment
        ? { ...context.assessment, scores: context.scores, learnerFeedback: context.learnerFeedback }
        : null,
      learners: context.learners,
    });
  } catch (error) {
    next(error);
  }
}

export async function saveDeliverableAssessment(req: Request, res: Response, next: NextFunction) {
  const user = res.locals.user;
  if (user.role !== "instructor") {
    res.status(403).json({ error: "Only assigned instructors can assess group deliverables." });
    return;
  }
  const id = uuid.safeParse(req.params.id);
  const parsed = assessmentBody.safeParse(req.body);
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: "Please score every criterion and check the feedback." });
    return;
  }
  try {
    const context = await getDeliverableAssessmentContext(id.data);
    if (!context) {
      res.status(404).json({ error: "Group deliverable not found." });
      return;
    }
    if (!(await instructorCanReviewProjectGroup(user.id, context.deliverable.projectGroupId))) {
      res.status(403).json({ error: "You can only assess deliverables for project groups assigned to you." });
      return;
    }
    if (!context.rubric) {
      res.status(400).json({ error: "This milestone has no rubric. Use the standard review instead." });
      return;
    }
    if (context.deliverable.status === "accepted") {
      res.status(409).json({ error: "This accepted deliverable can no longer be changed." });
      return;
    }

    const { rubric } = context;
    const criteriaById = new Map(rubric.criteria.map((c) => [c.id, c]));
    const scored = new Set(parsed.data.scores.map((s) => s.criterionId));
    if (
      scored.size !== parsed.data.scores.length ||
      scored.size !== criteriaById.size ||
      parsed.data.scores.some((s) => !criteriaById.has(s.criterionId))
    ) {
      res.status(400).json({ error: "Score every criterion in the rubric exactly once." });
      return;
    }
    const over = parsed.data.scores.find((s) => s.points > (criteriaById.get(s.criterionId)?.maxPoints ?? 0));
    if (over) {
      res.status(400).json({ error: `Points for "${criteriaById.get(over.criterionId)?.title}" are above the maximum.` });
      return;
    }
    const groupFeedback = parsed.data.groupFeedback || null;
    if (parsed.data.status === "changes_requested" && !groupFeedback) {
      res.status(400).json({ error: "Add feedback for the group when requesting changes." });
      return;
    }
    const memberIds = new Set(context.learners.map((l) => l.userId));
    if (parsed.data.learnerFeedback.some((f) => !memberIds.has(f.learnerId))) {
      res.status(400).json({ error: "Individual feedback can only go to learners in this project group." });
      return;
    }

    const assessment = await saveAssessment({
      deliverableId: id.data,
      rubricId: rubric.id,
      reviewerId: user.id,
      deliverableVersion: context.deliverable.version,
      scores: parsed.data.scores.map((s) => ({ criterionId: s.criterionId, points: s.points, comment: s.comment || null })),
      maxPoints: rubric.criteria.reduce((sum, c) => sum + c.maxPoints, 0),
      groupFeedback,
      learnerFeedback: parsed.data.learnerFeedback,
    });
    const deliverable = await reviewGroupDeliverable({
      id: id.data,
      reviewerId: user.id,
      status: parsed.data.status,
      feedback: groupFeedback,
    });
    if (!deliverable) {
      res.status(409).json({ error: "This accepted deliverable can no longer be changed." });
      return;
    }
    const participants = await getProjectGroupParticipants(deliverable.projectGroupId);
    await notifyUsers(participants.learnerIds, {
      type: "deliverable_reviewed",
      title: deliverable.status === "accepted" ? "Deliverable scored and accepted" : "Deliverable scored: changes requested",
      body: `${participants.groupName} · ${deliverable.title} · ${assessment.totalPoints}/${assessment.maxPoints}`,
      link: "/gradebook",
      refKey: deliverable.id,
      refresh: true,
    });
    res.json({ assessment, deliverable });
  } catch (error) {
    next(error);
  }
}

export async function gradebookHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    const user = res.locals.user;
    res.json({ entries: await getGradebook({ id: user.id, role: user.role }) });
  } catch (error) {
    next(error);
  }
}
