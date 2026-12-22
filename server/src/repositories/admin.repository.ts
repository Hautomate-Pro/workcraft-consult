import { and, desc, eq, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  auditEvents,
  classGroups,
  cohorts,
  contactMessages,
  courses,
  getDb,
  groupDeliverables,
  interestRegistrations,
  learningAnnouncements,
  learningResources,
  learningResourceUploads,
  classSessions,
  memberships,
  projectGroupMessages,
  projectGroups,
  projectMilestones,
  projectSubmissions,
  users,
} from "../db";

export function listInterest() {
  return getDb()
    .select()
    .from(interestRegistrations)
    .orderBy(desc(interestRegistrations.createdAt))
    .limit(2000);
}

export function listMessages() {
  return getDb()
    .select()
    .from(contactMessages)
    .orderBy(desc(contactMessages.createdAt))
    .limit(2000);
}

export async function setMessageStatus(
  id: string,
  status: "new" | "read" | "replied"
): Promise<boolean> {
  const rows = await getDb()
    .update(contactMessages)
    .set({ status })
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return rows.length > 0;
}

export function listUsers() {
  return getDb()
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      accountState: users.accountState,
      stateReason: users.stateReason,
      approvedAt: users.approvedAt,
      suspendedAt: users.suspendedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(2000);
}

export async function setUserAccountState(
  actorId: string,
  userId: string,
  accountState: "pending" | "active" | "suspended" | "rejected",
  reason: string
): Promise<{
  email: string;
  fullName: string;
  previousState: "pending" | "active" | "suspended" | "rejected";
  accountState: "pending" | "active" | "suspended" | "rejected";
} | null> {
  const [user] = await getDb()
    .select({
      email: users.email,
      fullName: users.fullName,
      accountState: users.accountState,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return null;

  const now = new Date();
  const rows = await getDb()
    .update(users)
    .set(
      accountState === "active"
        ? { accountState, stateReason: reason, approvedAt: now, approvedBy: actorId }
        : accountState === "suspended"
          ? { accountState, stateReason: reason, suspendedAt: now, suspendedBy: actorId }
          : { accountState, stateReason: reason }
    )
    .where(eq(users.id, userId))
    .returning({ id: users.id });

  if (rows.length === 0) return null;
  await getDb().insert(auditEvents).values({
    actorId,
    action: `account.${accountState}`,
    entityType: "user",
    entityId: userId,
    reason,
  });
  return {
    email: user.email,
    fullName: user.fullName,
    previousState: user.accountState,
    accountState,
  };
}

export function listCohorts() {
  return getDb()
    .select({
      id: cohorts.id,
      courseId: cohorts.courseId,
      courseTitle: courses.title,
      name: cohorts.name,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate,
      timezone: cohorts.timezone,
      paymentProvider: cohorts.paymentProvider,
      currency: cohorts.currency,
      tuitionAmountMinor: cohorts.tuitionAmountMinor,
      status: cohorts.status,
    })
    .from(cohorts)
    .innerJoin(courses, eq(cohorts.courseId, courses.id))
    .orderBy(desc(cohorts.createdAt))
    .limit(1000);
}

export async function listLearningSetup() {
  const [courseRows, cohortRows, classGroupRows, projectGroupRows, membershipRows] =
    await Promise.all([
      getDb().select().from(courses).orderBy(desc(courses.createdAt)).limit(500),
      listCohorts(),
      getDb().select().from(classGroups).orderBy(classGroups.name).limit(1000),
      getDb().select().from(projectGroups).orderBy(projectGroups.name).limit(1000),
      getDb()
        .select({
          id: memberships.id,
          userId: memberships.userId,
          fullName: users.fullName,
          email: users.email,
          cohortId: memberships.cohortId,
          cohortName: cohorts.name,
          classGroupId: memberships.classGroupId,
          projectGroupId: memberships.projectGroupId,
          membershipRole: memberships.role,
          startAt: memberships.startAt,
          endAt: memberships.endAt,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .leftJoin(cohorts, eq(memberships.cohortId, cohorts.id))
        .orderBy(desc(memberships.createdAt))
        .limit(2000),
    ]);
  return {
    courses: courseRows,
    cohorts: cohortRows,
    classGroups: classGroupRows,
    projectGroups: projectGroupRows,
    memberships: membershipRows,
  };
}

export async function createCourse(
  actorId: string,
  input: { title: string; slug: string; description?: string }
) {
  const [course] = await getDb()
    .insert(courses)
    .values({ ...input, description: input.description ?? null })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId,
    action: "course.created",
    entityType: "course",
    entityId: course.id,
  });
  return course;
}

export async function createCohort(
  actorId: string,
  input: {
    courseId: string;
    name: string;
    startDate: Date;
    endDate: Date;
    timezone: string;
    paymentProvider: "paystack" | "stripe";
    currency: "NGN" | "GBP";
    tuitionAmountMinor: number;
  }
) {
  const [cohort] = await getDb().insert(cohorts).values(input).returning();
  await getDb().insert(auditEvents).values({
    actorId,
    action: "cohort.created",
    entityType: "cohort",
    entityId: cohort.id,
  });
  return cohort;
}

export async function updateCohortPricing(
  actorId: string,
  cohortId: string,
  input: {
    paymentProvider: "paystack" | "stripe";
    currency: "NGN" | "GBP";
    tuitionAmountMinor: number;
    reason: string;
  }
) {
  const [cohort] = await getDb()
    .update(cohorts)
    .set({
      paymentProvider: input.paymentProvider,
      currency: input.currency,
      tuitionAmountMinor: input.tuitionAmountMinor,
    })
    .where(eq(cohorts.id, cohortId))
    .returning({ id: cohorts.id });
  if (!cohort) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "cohort.payment_pricing_updated",
    entityType: "cohort",
    entityId: cohort.id,
    reason: input.reason,
    metadata: {
      paymentProvider: input.paymentProvider,
      currency: input.currency,
      tuitionAmountMinor: input.tuitionAmountMinor,
    },
  });
  return true;
}

export async function setCohortStatus(
  actorId: string,
  cohortId: string,
  status: "active" | "completed" | "archived",
  reason: string
): Promise<"updated" | "not_found" | "invalid_transition"> {
  const [cohort] = await getDb()
    .select({ id: cohorts.id, status: cohorts.status })
    .from(cohorts)
    .where(eq(cohorts.id, cohortId))
    .limit(1);
  if (!cohort) return "not_found";

  const nextStatus: Record<typeof cohort.status, string[]> = {
    draft: ["active"],
    active: ["completed"],
    completed: ["archived"],
    archived: [],
  };
  if (!nextStatus[cohort.status]?.includes(status)) return "invalid_transition";

  const updated = await getDb()
    .update(cohorts)
    .set({ status })
    .where(and(eq(cohorts.id, cohortId), eq(cohorts.status, cohort.status)))
    .returning({ id: cohorts.id });
  if (updated.length === 0) return "invalid_transition";
  await getDb().insert(auditEvents).values({
    actorId,
    action: `cohort.status_${status}`,
    entityType: "cohort",
    entityId: cohortId,
    reason,
    metadata: { previousStatus: cohort.status, status },
  });
  return "updated";
}

export async function createClassGroup(
  actorId: string,
  cohortId: string,
  name: string
) {
  const [group] = await getDb()
    .insert(classGroups)
    .values({ cohortId, name })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId,
    action: "class_group.created",
    entityType: "class_group",
    entityId: group.id,
    metadata: { cohortId },
  });
  return group;
}

export async function createProjectGroup(
  actorId: string,
  cohortId: string,
  name: string,
  brief: string | undefined
) {
  const [group] = await getDb()
    .insert(projectGroups)
    .values({ cohortId, name, brief: brief ?? null })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId,
    action: "project_group.created",
    entityType: "project_group",
    entityId: group.id,
    metadata: { cohortId },
  });
  return group;
}

export async function createMembership(
  actorId: string,
  input: {
    userId: string;
    cohortId: string;
    classGroupId?: string;
    projectGroupId?: string;
    role: "learner" | "trainer" | "assessor" | "supervisor";
    reason: string;
  }
) {
  const [user] = await getDb()
    .select({ id: users.id, role: users.role, accountState: users.accountState })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user || user.accountState !== "active") {
    return { error: "Only active accounts can be assigned." as const };
  }
  if (
    (user.role === "learner" && input.role !== "learner") ||
    (user.role === "instructor" && input.role === "learner") ||
    user.role === "admin"
  ) {
    return { error: "The assignment role does not match this account." as const };
  }

  if (input.classGroupId) {
    const [group] = await getDb()
      .select({ id: classGroups.id })
      .from(classGroups)
      .where(and(eq(classGroups.id, input.classGroupId), eq(classGroups.cohortId, input.cohortId)))
      .limit(1);
    if (!group || input.projectGroupId) return { error: "Invalid group assignment." as const };
    if (input.role === "supervisor") return { error: "Supervisors must be assigned to project groups." as const };
  } else if (input.projectGroupId) {
    const [group] = await getDb()
      .select({ id: projectGroups.id })
      .from(projectGroups)
      .where(and(eq(projectGroups.id, input.projectGroupId), eq(projectGroups.cohortId, input.cohortId)))
      .limit(1);
    if (!group || input.role === "trainer") return { error: "Invalid group assignment." as const };
  } else {
    return { error: "Select a class or project group." as const };
  }

  const [duplicate] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, input.userId),
        eq(memberships.cohortId, input.cohortId),
        input.classGroupId
          ? eq(memberships.classGroupId, input.classGroupId)
          : isNull(memberships.classGroupId),
        input.projectGroupId
          ? eq(memberships.projectGroupId, input.projectGroupId)
          : isNull(memberships.projectGroupId),
        eq(memberships.role, input.role),
        isNull(memberships.endAt)
      )
    )
    .limit(1);
  if (duplicate) return { error: "This account already has that active assignment." as const };

  const [membership] = await getDb()
    .insert(memberships)
    .values({
      userId: input.userId,
      cohortId: input.cohortId,
      classGroupId: input.classGroupId ?? null,
      projectGroupId: input.projectGroupId ?? null,
      role: input.role,
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId,
    action: "membership.assigned",
    entityType: "membership",
    entityId: membership.id,
    reason: input.reason,
    metadata: {
      userId: input.userId,
      cohortId: input.cohortId,
      classGroupId: input.classGroupId ?? null,
      projectGroupId: input.projectGroupId ?? null,
      role: input.role,
    },
  });
  return { membership };
}

export async function revokeMembership(actorId: string, membershipId: string, reason: string) {
  const [membership] = await getDb()
    .update(memberships)
    .set({ endAt: new Date() })
    .where(and(eq(memberships.id, membershipId), isNull(memberships.endAt)))
    .returning({ id: memberships.id });
  if (!membership) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "membership.revoked",
    entityType: "membership",
    entityId: membership.id,
    reason,
  });
  return true;
}

export async function setUserRole(
  actorId: string,
  userId: string,
  role: "learner" | "instructor" | "admin",
  reason: string
) {
  if (actorId === userId) return { error: "You cannot change your own account role." as const };
  const [user] = await getDb()
    .select({ id: users.id, role: users.role, accountState: users.accountState })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return null;

  if (user.role === "admin" && user.accountState === "active" && role !== "admin") {
    const activeAdmins = await getDb()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "admin"), eq(users.accountState, "active")));
    if (activeAdmins.length <= 1) {
      return { error: "The last active admin cannot be demoted." as const };
    }
  }

  await getDb().update(users).set({ role }).where(eq(users.id, userId));
  await getDb().insert(auditEvents).values({
    actorId,
    action: `account.role_${role}`,
    entityType: "user",
    entityId: userId,
    reason,
    metadata: { previousRole: user.role, role },
  });
  return { ok: true as const };
}

// ---------------------------------------------------------------------------
// Editing, deleting empty groups, moving members, audit log
// ---------------------------------------------------------------------------

export async function updateCourseDetails(
  actorId: string,
  id: string,
  input: { title: string; description: string | null }
) {
  const [course] = await getDb()
    .update(courses)
    .set({ title: input.title, description: input.description })
    .where(eq(courses.id, id))
    .returning({ id: courses.id });
  if (!course) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "course.updated",
    entityType: "course",
    entityId: id,
    metadata: { title: input.title },
  });
  return true;
}

export async function updateCohortDetails(
  actorId: string,
  id: string,
  input: { name: string; startDate: Date; endDate: Date; timezone: string }
) {
  const [cohort] = await getDb()
    .update(cohorts)
    .set(input)
    .where(eq(cohorts.id, id))
    .returning({ id: cohorts.id });
  if (!cohort) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "cohort.updated",
    entityType: "cohort",
    entityId: id,
    metadata: {
      name: input.name,
      startDate: input.startDate.toISOString(),
      endDate: input.endDate.toISOString(),
      timezone: input.timezone,
    },
  });
  return true;
}

export async function updateClassGroupName(actorId: string, id: string, name: string) {
  const [group] = await getDb()
    .update(classGroups)
    .set({ name })
    .where(eq(classGroups.id, id))
    .returning({ id: classGroups.id });
  if (!group) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "class_group.updated",
    entityType: "class_group",
    entityId: id,
    metadata: { name },
  });
  return true;
}

export async function updateProjectGroupDetails(
  actorId: string,
  id: string,
  input: { name: string; brief: string | null }
) {
  const [group] = await getDb()
    .update(projectGroups)
    .set(input)
    .where(eq(projectGroups.id, id))
    .returning({ id: projectGroups.id });
  if (!group) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "project_group.updated",
    entityType: "project_group",
    entityId: id,
    metadata: { name: input.name },
  });
  return true;
}

async function countRows(table: PgTable, condition: SQL): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(table)
    .where(condition);
  return Number(row?.n ?? 0);
}

/** A group can only be deleted when nothing at all refers to it. Returns what is still attached. */
export async function classGroupUsage(id: string): Promise<string[]> {
  const checks: Array<[string, Promise<number>]> = [
    ["members", countRows(memberships, eq(memberships.classGroupId, id))],
    ["resources", countRows(learningResources, eq(learningResources.classGroupId, id))],
    ["uploads", countRows(learningResourceUploads, eq(learningResourceUploads.classGroupId, id))],
    ["announcements", countRows(learningAnnouncements, eq(learningAnnouncements.classGroupId, id))],
    ["class sessions", countRows(classSessions, eq(classSessions.classGroupId, id))],
  ];
  const results = await Promise.all(checks.map(async ([label, p]) => [label, await p] as const));
  return results.filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`);
}

export async function projectGroupUsage(id: string): Promise<string[]> {
  const checks: Array<[string, Promise<number>]> = [
    ["members", countRows(memberships, eq(memberships.projectGroupId, id))],
    ["milestones", countRows(projectMilestones, eq(projectMilestones.projectGroupId, id))],
    ["deliverables", countRows(groupDeliverables, eq(groupDeliverables.projectGroupId, id))],
    ["submissions", countRows(projectSubmissions, eq(projectSubmissions.projectGroupId, id))],
    ["messages", countRows(projectGroupMessages, eq(projectGroupMessages.projectGroupId, id))],
  ];
  const results = await Promise.all(checks.map(async ([label, p]) => [label, await p] as const));
  return results.filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`);
}

export async function deleteClassGroup(actorId: string, id: string) {
  const [group] = await getDb().delete(classGroups).where(eq(classGroups.id, id)).returning({ id: classGroups.id, name: classGroups.name });
  if (!group) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "class_group.deleted",
    entityType: "class_group",
    entityId: id,
    metadata: { name: group.name },
  });
  return true;
}

export async function deleteProjectGroup(actorId: string, id: string) {
  const [group] = await getDb().delete(projectGroups).where(eq(projectGroups.id, id)).returning({ id: projectGroups.id, name: projectGroups.name });
  if (!group) return false;
  await getDb().insert(auditEvents).values({
    actorId,
    action: "project_group.deleted",
    entityType: "project_group",
    entityId: id,
    metadata: { name: group.name },
  });
  return true;
}

/** Moves someone to another project group of the same cohort: assign to the new group first, then end the old one. */
export async function moveProjectMembership(
  actorId: string,
  membershipId: string,
  targetProjectGroupId: string,
  reason: string
) {
  const [current] = await getDb()
    .select()
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), isNull(memberships.endAt)))
    .limit(1);
  if (!current || !current.projectGroupId || !current.cohortId) {
    return { error: "That assignment is not an active project group assignment." as const };
  }
  if (current.projectGroupId === targetProjectGroupId) {
    return { error: "They are already in that project group." as const };
  }
  const created = await createMembership(actorId, {
    userId: current.userId,
    cohortId: current.cohortId,
    projectGroupId: targetProjectGroupId,
    role: current.role,
    reason,
  });
  if ("error" in created) return created;
  await revokeMembership(actorId, membershipId, `Moved to another project group. ${reason}`);
  return { membership: created.membership };
}

export async function listAuditEvents(options: {
  limit: number;
  before?: Date;
  entityType?: string;
  actionPrefix?: string;
}) {
  const conditions = [];
  if (options.before) conditions.push(lt(auditEvents.createdAt, options.before));
  if (options.entityType) conditions.push(eq(auditEvents.entityType, options.entityType));
  if (options.actionPrefix) conditions.push(sql`${auditEvents.action} like ${options.actionPrefix + "%"}`);
  return getDb()
    .select({
      id: auditEvents.id,
      action: auditEvents.action,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      reason: auditEvents.reason,
      metadata: auditEvents.metadata,
      createdAt: auditEvents.createdAt,
      actorName: users.fullName,
      actorEmail: users.email,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(auditEvents.createdAt))
    .limit(options.limit);
}
