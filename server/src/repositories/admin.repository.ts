import { and, desc, eq, isNull } from "drizzle-orm";
import {
  auditEvents,
  classGroups,
  cohorts,
  contactMessages,
  courses,
  getDb,
  interestRegistrations,
  memberships,
  projectGroups,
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
