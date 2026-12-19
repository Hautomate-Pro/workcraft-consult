import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  assessmentLearnerFeedback,
  assessmentScores,
  assessments,
  auditEvents,
  cohorts,
  courses,
  getDb,
  groupDeliverables,
  memberships,
  projectGroups,
  projectMilestones,
  rubricCriteria,
  rubrics,
  users,
} from "../db";

export type CriterionInput = { title: string; description?: string | null; maxPoints: number };

async function withCriteria(rows: Array<typeof rubrics.$inferSelect & { courseTitle?: string }>) {
  if (rows.length === 0) return [];
  const criteria = await getDb()
    .select()
    .from(rubricCriteria)
    .where(inArray(rubricCriteria.rubricId, rows.map((r) => r.id)))
    .orderBy(asc(rubricCriteria.sortOrder));
  return rows.map((row) => ({
    ...row,
    criteria: criteria.filter((c) => c.rubricId === row.id),
  }));
}

export async function listRubrics(options: { courseId?: string; includeArchived?: boolean }) {
  const conditions = [];
  if (options.courseId) conditions.push(eq(rubrics.courseId, options.courseId));
  if (!options.includeArchived) conditions.push(isNull(rubrics.archivedAt));
  const rows = await getDb()
    .select({
      id: rubrics.id,
      courseId: rubrics.courseId,
      name: rubrics.name,
      description: rubrics.description,
      createdBy: rubrics.createdBy,
      archivedAt: rubrics.archivedAt,
      createdAt: rubrics.createdAt,
      courseTitle: courses.title,
    })
    .from(rubrics)
    .innerJoin(courses, eq(courses.id, rubrics.courseId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(rubrics.createdAt));
  return withCriteria(rows as never);
}

export async function getRubric(id: string) {
  const [row] = await getDb().select().from(rubrics).where(eq(rubrics.id, id)).limit(1);
  if (!row) return null;
  return (await withCriteria([row]))[0];
}

export async function createRubric(input: {
  courseId: string;
  name: string;
  description: string | null;
  criteria: CriterionInput[];
  createdBy: string;
}) {
  const db = getDb();
  const [rubric] = await db
    .insert(rubrics)
    .values({
      courseId: input.courseId,
      name: input.name,
      description: input.description,
      createdBy: input.createdBy,
    })
    .returning();
  await db.insert(rubricCriteria).values(
    input.criteria.map((c, index) => ({
      rubricId: rubric.id,
      title: c.title,
      description: c.description ?? null,
      maxPoints: c.maxPoints,
      sortOrder: index,
    }))
  );
  await db.insert(auditEvents).values({
    actorId: input.createdBy,
    action: "rubric.created",
    entityType: "rubric",
    entityId: rubric.id,
  });
  return getRubric(rubric.id);
}

export async function rubricHasAssessments(rubricId: string) {
  const [row] = await getDb()
    .select({ id: assessments.id })
    .from(assessments)
    .where(eq(assessments.rubricId, rubricId))
    .limit(1);
  return Boolean(row);
}

/** Name and description can always change. Criteria only change while no assessment uses the rubric. */
export async function updateRubric(input: {
  id: string;
  name: string;
  description: string | null;
  criteria?: CriterionInput[];
  actorId: string;
}) {
  const db = getDb();
  await db.update(rubrics).set({ name: input.name, description: input.description }).where(eq(rubrics.id, input.id));
  if (input.criteria) {
    await db.delete(rubricCriteria).where(eq(rubricCriteria.rubricId, input.id));
    await db.insert(rubricCriteria).values(
      input.criteria.map((c, index) => ({
        rubricId: input.id,
        title: c.title,
        description: c.description ?? null,
        maxPoints: c.maxPoints,
        sortOrder: index,
      }))
    );
  }
  await db.insert(auditEvents).values({
    actorId: input.actorId,
    action: "rubric.updated",
    entityType: "rubric",
    entityId: input.id,
  });
  return getRubric(input.id);
}

export async function setRubricArchived(id: string, archived: boolean, actorId: string) {
  await getDb()
    .update(rubrics)
    .set({ archivedAt: archived ? new Date() : null })
    .where(eq(rubrics.id, id));
  await getDb().insert(auditEvents).values({
    actorId,
    action: archived ? "rubric.archived" : "rubric.restored",
    entityType: "rubric",
    entityId: id,
  });
  return getRubric(id);
}

export async function courseIdForProjectGroup(projectGroupId: string) {
  const [row] = await getDb()
    .select({ courseId: cohorts.courseId })
    .from(projectGroups)
    .innerJoin(cohorts, eq(cohorts.id, projectGroups.cohortId))
    .where(eq(projectGroups.id, projectGroupId))
    .limit(1);
  return row?.courseId ?? null;
}

/** Everything the review form needs for one deliverable. */
export async function getDeliverableAssessmentContext(deliverableId: string) {
  const db = getDb();
  const [deliverable] = await db
    .select({
      id: groupDeliverables.id,
      projectGroupId: groupDeliverables.projectGroupId,
      status: groupDeliverables.status,
      version: groupDeliverables.version,
      rubricId: projectMilestones.rubricId,
    })
    .from(groupDeliverables)
    .innerJoin(projectMilestones, eq(projectMilestones.id, groupDeliverables.milestoneId))
    .where(eq(groupDeliverables.id, deliverableId))
    .limit(1);
  if (!deliverable) return null;

  const rubric = deliverable.rubricId ? await getRubric(deliverable.rubricId) : null;
  const [assessment] = await db.select().from(assessments).where(eq(assessments.deliverableId, deliverableId)).limit(1);
  const scores = assessment
    ? await db.select().from(assessmentScores).where(eq(assessmentScores.assessmentId, assessment.id))
    : [];
  const learnerFeedback = assessment
    ? await db.select().from(assessmentLearnerFeedback).where(eq(assessmentLearnerFeedback.assessmentId, assessment.id))
    : [];
  const now = new Date();
  const learners = await db
    .select({ userId: users.id, fullName: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.projectGroupId, deliverable.projectGroupId),
        eq(memberships.role, "learner"),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .orderBy(asc(users.fullName));

  return { deliverable, rubric, assessment: assessment ?? null, scores, learnerFeedback, learners };
}

export async function saveAssessment(input: {
  deliverableId: string;
  rubricId: string;
  reviewerId: string;
  deliverableVersion: number;
  scores: Array<{ criterionId: string; points: number; comment: string | null }>;
  maxPoints: number;
  groupFeedback: string | null;
  learnerFeedback: Array<{ learnerId: string; message: string }>;
}) {
  const db = getDb();
  const totalPoints = input.scores.reduce((sum, s) => sum + s.points, 0);
  const [assessment] = await db
    .insert(assessments)
    .values({
      deliverableId: input.deliverableId,
      rubricId: input.rubricId,
      reviewerId: input.reviewerId,
      deliverableVersion: input.deliverableVersion,
      totalPoints,
      maxPoints: input.maxPoints,
      groupFeedback: input.groupFeedback,
    })
    .onConflictDoUpdate({
      target: assessments.deliverableId,
      set: {
        rubricId: input.rubricId,
        reviewerId: input.reviewerId,
        deliverableVersion: input.deliverableVersion,
        totalPoints,
        maxPoints: input.maxPoints,
        groupFeedback: input.groupFeedback,
        updatedAt: new Date(),
      },
    })
    .returning();

  await db.delete(assessmentScores).where(eq(assessmentScores.assessmentId, assessment.id));
  await db.insert(assessmentScores).values(
    input.scores.map((s) => ({
      assessmentId: assessment.id,
      criterionId: s.criterionId,
      points: s.points,
      comment: s.comment,
    }))
  );
  await db.delete(assessmentLearnerFeedback).where(eq(assessmentLearnerFeedback.assessmentId, assessment.id));
  if (input.learnerFeedback.length > 0) {
    await db.insert(assessmentLearnerFeedback).values(
      input.learnerFeedback.map((f) => ({ assessmentId: assessment.id, learnerId: f.learnerId, message: f.message }))
    );
  }
  await db.insert(auditEvents).values({
    actorId: input.reviewerId,
    action: "assessment.saved",
    entityType: "group_deliverable",
    entityId: input.deliverableId,
    metadata: { totalPoints, maxPoints: input.maxPoints, version: input.deliverableVersion },
  });
  return assessment;
}

/**
 * Assessed group deliverables the user may see.
 * Learners: their own project groups, with only their own private feedback.
 * Instructors: groups they are assigned to. Admins: everything.
 */
export async function getGradebook(user: { id: string; role: "learner" | "instructor" | "admin" }) {
  const db = getDb();
  const now = new Date();
  let groupIds: string[] | null = null;
  if (user.role !== "admin") {
    const roles = user.role === "learner" ? (["learner"] as const) : (["trainer", "assessor", "supervisor"] as const);
    const rows = await db
      .select({ projectGroupId: memberships.projectGroupId })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, user.id),
          inArray(memberships.role, [...roles]),
          sql`${memberships.projectGroupId} is not null`,
          lte(memberships.startAt, now),
          or(isNull(memberships.endAt), gt(memberships.endAt, now))
        )
      );
    groupIds = [...new Set(rows.map((r) => r.projectGroupId).filter((id): id is string => id !== null))];
    if (groupIds.length === 0) return [];
  }

  const rows = await db
    .select({
      assessmentId: assessments.id,
      deliverableId: groupDeliverables.id,
      projectGroupId: groupDeliverables.projectGroupId,
      projectGroupName: projectGroups.name,
      cohortName: cohorts.name,
      courseTitle: courses.title,
      milestoneTitle: projectMilestones.title,
      deliverableTitle: groupDeliverables.title,
      status: groupDeliverables.status,
      version: assessments.deliverableVersion,
      totalPoints: assessments.totalPoints,
      maxPoints: assessments.maxPoints,
      groupFeedback: assessments.groupFeedback,
      rubricId: assessments.rubricId,
      rubricName: rubrics.name,
      updatedAt: assessments.updatedAt,
    })
    .from(assessments)
    .innerJoin(groupDeliverables, eq(groupDeliverables.id, assessments.deliverableId))
    .innerJoin(projectGroups, eq(projectGroups.id, groupDeliverables.projectGroupId))
    .innerJoin(cohorts, eq(cohorts.id, projectGroups.cohortId))
    .innerJoin(courses, eq(courses.id, cohorts.courseId))
    .innerJoin(projectMilestones, eq(projectMilestones.id, groupDeliverables.milestoneId))
    .innerJoin(rubrics, eq(rubrics.id, assessments.rubricId))
    .where(groupIds ? inArray(groupDeliverables.projectGroupId, groupIds) : undefined)
    .orderBy(desc(assessments.updatedAt));
  if (rows.length === 0) return [];

  const assessmentIds = rows.map((r) => r.assessmentId);
  const scoreRows = await db
    .select({
      assessmentId: assessmentScores.assessmentId,
      criterionId: rubricCriteria.id,
      title: rubricCriteria.title,
      description: rubricCriteria.description,
      maxPoints: rubricCriteria.maxPoints,
      sortOrder: rubricCriteria.sortOrder,
      points: assessmentScores.points,
      comment: assessmentScores.comment,
    })
    .from(assessmentScores)
    .innerJoin(rubricCriteria, eq(rubricCriteria.id, assessmentScores.criterionId))
    .where(inArray(assessmentScores.assessmentId, assessmentIds))
    .orderBy(asc(rubricCriteria.sortOrder));

  const feedbackConditions = [inArray(assessmentLearnerFeedback.assessmentId, assessmentIds)];
  if (user.role === "learner") feedbackConditions.push(eq(assessmentLearnerFeedback.learnerId, user.id));
  const feedbackRows = await db
    .select({
      assessmentId: assessmentLearnerFeedback.assessmentId,
      learnerId: assessmentLearnerFeedback.learnerId,
      learnerName: users.fullName,
      message: assessmentLearnerFeedback.message,
    })
    .from(assessmentLearnerFeedback)
    .innerJoin(users, eq(users.id, assessmentLearnerFeedback.learnerId))
    .where(and(...feedbackConditions));

  return rows.map((row) => ({
    ...row,
    criteria: scoreRows
      .filter((s) => s.assessmentId === row.assessmentId)
      .map(({ assessmentId: _a, sortOrder: _s, ...rest }) => rest),
    learnerFeedback: feedbackRows
      .filter((f) => f.assessmentId === row.assessmentId)
      .map(({ assessmentId: _a, ...rest }) => rest),
  }));
}

export async function courseExists(courseId: string) {
  const [row] = await getDb().select({ id: courses.id }).from(courses).where(eq(courses.id, courseId)).limit(1);
  return Boolean(row);
}
