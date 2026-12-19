import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  auditEvents,
  classGroups,
  classSessionAttendance,
  classSessions,
  cohorts,
  courses,
  getDb,
  groupDeliverables,
  groupDeliverableVersions,
  learningAnnouncements,
  learningResourceProgress,
  learningResources,
  learningResourceUploads,
  memberships,
  portfolioEntries,
  projectGroups,
  projectGroupMessages,
  projectMilestones,
  projectMilestoneProgress,
  projectSubmissions,
  users,
} from "../db";

export async function getLearningWorkspace(
  userId: string,
  role: "learner" | "instructor" | "admin"
) {
  const now = new Date();
  const memberRoles =
    role === "learner"
      ? ["learner" as const]
      : role === "instructor"
        ? (["trainer", "assessor", "supervisor"] as const)
        : ([] as const);
  if (memberRoles.length === 0) {
    return {
      courses: [],
      resources: [],
      resourceProgress: [],
      classSessions: [],
      sessionAttendance: [],
      announcements: [],
      groupLearners: [],
      projectGroups: [],
      projectSubmissions: [],
      groupDeliverables: [],
      groupDeliverableVersions: [],
      projectMilestones: [],
      milestoneProgress: [],
      portfolioEntries: [],
    };
  }
  const activeMemberships = await getDb()
    .select({
      cohortId: memberships.cohortId,
      classGroupId: memberships.classGroupId,
      projectGroupId: memberships.projectGroupId,
      classGroupName: classGroups.name,
      projectGroupName: projectGroups.name,
      cohortName: cohorts.name,
      courseTitle: courses.title,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate,
      cohortStatus: cohorts.status,
      membershipRole: memberships.role,
    })
    .from(memberships)
    .innerJoin(cohorts, eq(memberships.cohortId, cohorts.id))
    .innerJoin(courses, eq(cohorts.courseId, courses.id))
    .leftJoin(classGroups, eq(memberships.classGroupId, classGroups.id))
    .leftJoin(projectGroups, eq(memberships.projectGroupId, projectGroups.id))
    .where(
      and(
        eq(memberships.userId, userId),
        inArray(memberships.role, [...memberRoles]),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    );

  const cohortIds = [
    ...new Set(
      activeMemberships
        .map((membership) => membership.cohortId)
        .filter((id): id is string => id !== null)
    ),
  ];
  if (cohortIds.length === 0) {
    return {
      courses: [],
      resources: [],
      resourceProgress: [],
      classSessions: [],
      sessionAttendance: [],
      announcements: [],
      groupLearners: [],
      projectGroups: [],
      projectSubmissions: [],
      groupDeliverables: [],
      groupDeliverableVersions: [],
      projectMilestones: [],
      milestoneProgress: [],
      portfolioEntries: [],
    };
  }

  const projectGroupIds = [
    ...new Set(
      activeMemberships
        .map((membership) => membership.projectGroupId)
        .filter((id): id is string => id !== null)
    ),
  ];
  const classGroupIds = [
    ...new Set(
      activeMemberships
        .map((membership) => membership.classGroupId)
        .filter((id): id is string => id !== null)
    ),
  ];
  const sessionClassGroupIds =
    role === "instructor"
      ? [
          ...new Set(
            activeMemberships
              .filter(
                (membership) =>
                  membership.membershipRole === "trainer" ||
                  membership.membershipRole === "assessor"
              )
              .map((membership) => membership.classGroupId)
              .filter((id): id is string => id !== null)
          ),
        ]
      : classGroupIds;
  const resourceConditions = [inArray(learningResources.cohortId, cohortIds)];
  if (role === "learner") {
    resourceConditions.push(
      eq(learningResources.published, true),
      lte(learningResources.releaseAt, now)
    );
  }
  const resourceRows = await getDb()
    .select()
    .from(learningResources)
    .where(and(...resourceConditions))
    .orderBy(desc(learningResources.version));

  const accessibleResources = resourceRows.filter(
    (resource) => resource.classGroupId === null || classGroupIds.includes(resource.classGroupId)
  );
  const latestResources = new Map<string, (typeof accessibleResources)[number]>();
  for (const resource of accessibleResources) {
    if (!latestResources.has(resource.resourceKey)) latestResources.set(resource.resourceKey, resource);
  }

  const announcementRows = await getDb()
    .select()
    .from(learningAnnouncements)
    .where(
      and(
        inArray(learningAnnouncements.cohortId, cohortIds),
        lte(learningAnnouncements.publishedAt, now)
      )
    )
    .orderBy(desc(learningAnnouncements.publishedAt));
  const visibleAnnouncements = announcementRows.filter(
    (announcement) =>
      announcement.classGroupId === null || classGroupIds.includes(announcement.classGroupId)
  );
  const groupLearners =
    role === "instructor" && classGroupIds.length > 0
      ? await getDb()
          .selectDistinct({
            userId: memberships.userId,
            fullName: users.fullName,
            email: users.email,
            cohortId: memberships.cohortId,
            classGroupId: memberships.classGroupId,
          })
          .from(memberships)
          .innerJoin(users, eq(memberships.userId, users.id))
          .where(
            and(
              inArray(memberships.classGroupId, classGroupIds),
              eq(memberships.role, "learner"),
              eq(users.accountState, "active"),
              lte(memberships.startAt, now),
              or(isNull(memberships.endAt), gt(memberships.endAt, now))
            )
          )
          .orderBy(asc(users.fullName), asc(users.email))
      : [];
  const resourceIds = [...latestResources.values()].map((resource) => resource.id);
  const progressLearnerIds =
    role === "learner"
      ? [userId]
      : role === "instructor"
        ? [...new Set(groupLearners.map((learner) => learner.userId))]
        : [];
  const resourceProgressRows =
    resourceIds.length > 0 && progressLearnerIds.length > 0
      ? await getDb()
          .select({
            resourceId: learningResourceProgress.resourceId,
            learnerId: learningResourceProgress.learnerId,
            learnerName: users.fullName,
            completedAt: learningResourceProgress.completedAt,
          })
          .from(learningResourceProgress)
          .innerJoin(users, eq(learningResourceProgress.learnerId, users.id))
          .where(
            and(
              inArray(learningResourceProgress.resourceId, resourceIds),
              inArray(learningResourceProgress.learnerId, progressLearnerIds),
              isNotNull(learningResourceProgress.completedAt)
            )
          )
      : [];
  const classSessionRows =
    sessionClassGroupIds.length > 0
      ? await getDb()
          .select({
            id: classSessions.id,
            cohortId: classSessions.cohortId,
            classGroupId: classSessions.classGroupId,
            cohortName: cohorts.name,
            courseTitle: courses.title,
            classGroupName: classGroups.name,
            title: classSessions.title,
            description: classSessions.description,
            startsAt: classSessions.startsAt,
            endsAt: classSessions.endsAt,
            meetingUrl: classSessions.meetingUrl,
            location: classSessions.location,
          })
          .from(classSessions)
          .innerJoin(cohorts, eq(classSessions.cohortId, cohorts.id))
          .innerJoin(courses, eq(cohorts.courseId, courses.id))
          .innerJoin(classGroups, eq(classSessions.classGroupId, classGroups.id))
          .where(inArray(classSessions.classGroupId, sessionClassGroupIds))
          .orderBy(desc(classSessions.startsAt))
          .limit(500)
      : [];
  classSessionRows.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const sessionIds = classSessionRows.map((session) => session.id);
  const sessionLearnerIds =
    role === "learner"
      ? [userId]
      : role === "instructor"
        ? [
            ...new Set(
              groupLearners
                .filter(
                  (learner) =>
                    learner.classGroupId !== null &&
                    sessionClassGroupIds.includes(learner.classGroupId)
                )
                .map((learner) => learner.userId)
            ),
          ]
        : [];
  const sessionAttendanceRows =
    sessionIds.length > 0 && sessionLearnerIds.length > 0
      ? await getDb()
          .select({
            sessionId: classSessionAttendance.sessionId,
            learnerId: classSessionAttendance.learnerId,
            learnerName: users.fullName,
            status: classSessionAttendance.status,
            markedAt: classSessionAttendance.markedAt,
          })
          .from(classSessionAttendance)
          .innerJoin(users, eq(classSessionAttendance.learnerId, users.id))
          .where(
            and(
              inArray(classSessionAttendance.sessionId, sessionIds),
              inArray(classSessionAttendance.learnerId, sessionLearnerIds)
            )
          )
      : [];
  const projectGroupRows =
    projectGroupIds.length > 0
      ? await getDb()
          .select({
            id: projectGroups.id,
            cohortId: projectGroups.cohortId,
            cohortName: cohorts.name,
            name: projectGroups.name,
            brief: projectGroups.brief,
          })
          .from(projectGroups)
          .innerJoin(cohorts, eq(projectGroups.cohortId, cohorts.id))
          .where(inArray(projectGroups.id, projectGroupIds))
          .orderBy(asc(projectGroups.name))
      : [];
  const projectSubmissionRows =
    projectGroupIds.length > 0
      ? await getDb()
          .select({
            id: projectSubmissions.id,
            projectGroupId: projectSubmissions.projectGroupId,
            projectGroupName: projectGroups.name,
            learnerId: projectSubmissions.learnerId,
            learnerName: users.fullName,
            title: projectSubmissions.title,
            summary: projectSubmissions.summary,
            url: projectSubmissions.url,
            status: projectSubmissions.status,
            reviewerFeedback: projectSubmissions.reviewerFeedback,
            reviewedAt: projectSubmissions.reviewedAt,
            submittedAt: projectSubmissions.submittedAt,
          })
          .from(projectSubmissions)
          .innerJoin(projectGroups, eq(projectSubmissions.projectGroupId, projectGroups.id))
          .innerJoin(users, eq(projectSubmissions.learnerId, users.id))
          .where(
            and(
              inArray(projectSubmissions.projectGroupId, projectGroupIds),
              ...(role === "learner" ? [eq(projectSubmissions.learnerId, userId)] : [])
            )
          )
          .orderBy(desc(projectSubmissions.submittedAt))
      : [];
  const groupDeliverableRows =
    projectGroupIds.length > 0
      ? await getDb()
          .select({
            id: groupDeliverables.id,
            projectGroupId: groupDeliverables.projectGroupId,
            projectGroupName: projectGroups.name,
            milestoneId: groupDeliverables.milestoneId,
            milestoneTitle: projectMilestones.title,
            title: groupDeliverables.title,
            summary: groupDeliverables.summary,
            url: groupDeliverables.url,
            submittedBy: groupDeliverables.submittedBy,
            submitterName: users.fullName,
            status: groupDeliverables.status,
            reviewerFeedback: groupDeliverables.reviewerFeedback,
            reviewedAt: groupDeliverables.reviewedAt,
            version: groupDeliverables.version,
            submittedAt: groupDeliverables.submittedAt,
          })
          .from(groupDeliverables)
          .innerJoin(projectGroups, eq(groupDeliverables.projectGroupId, projectGroups.id))
          .innerJoin(projectMilestones, eq(groupDeliverables.milestoneId, projectMilestones.id))
          .innerJoin(users, eq(groupDeliverables.submittedBy, users.id))
          .where(inArray(groupDeliverables.projectGroupId, projectGroupIds))
          .orderBy(desc(groupDeliverables.submittedAt))
      : [];
  const groupDeliverableIds = groupDeliverableRows.map((deliverable) => deliverable.id);
  const groupDeliverableVersionRows =
    groupDeliverableIds.length > 0
      ? await getDb()
          .select({
            id: groupDeliverableVersions.id,
            deliverableId: groupDeliverableVersions.deliverableId,
            version: groupDeliverableVersions.version,
            title: groupDeliverableVersions.title,
            summary: groupDeliverableVersions.summary,
            url: groupDeliverableVersions.url,
            submittedBy: groupDeliverableVersions.submittedBy,
            submitterName: users.fullName,
            createdAt: groupDeliverableVersions.createdAt,
          })
          .from(groupDeliverableVersions)
          .innerJoin(users, eq(groupDeliverableVersions.submittedBy, users.id))
          .where(inArray(groupDeliverableVersions.deliverableId, groupDeliverableIds))
          .orderBy(desc(groupDeliverableVersions.version))
      : [];
  const milestoneRows =
    projectGroupIds.length > 0
      ? await getDb()
          .select({
            id: projectMilestones.id,
            projectGroupId: projectMilestones.projectGroupId,
            title: projectMilestones.title,
            description: projectMilestones.description,
            dueAt: projectMilestones.dueAt,
            createdAt: projectMilestones.createdAt,
          })
          .from(projectMilestones)
          .where(inArray(projectMilestones.projectGroupId, projectGroupIds))
          .orderBy(asc(projectMilestones.dueAt), asc(projectMilestones.createdAt))
      : [];
  const milestoneIds = milestoneRows.map((milestone) => milestone.id);
  const milestoneProgressRows =
    milestoneIds.length > 0
      ? await getDb()
          .select({
            id: projectMilestoneProgress.id,
            milestoneId: projectMilestoneProgress.milestoneId,
            learnerId: projectMilestoneProgress.learnerId,
            learnerName: users.fullName,
            status: projectMilestoneProgress.status,
            note: projectMilestoneProgress.note,
            completedAt: projectMilestoneProgress.completedAt,
            updatedAt: projectMilestoneProgress.updatedAt,
          })
          .from(projectMilestoneProgress)
          .innerJoin(users, eq(projectMilestoneProgress.learnerId, users.id))
          .where(
            and(
              inArray(projectMilestoneProgress.milestoneId, milestoneIds),
              ...(role === "learner" ? [eq(projectMilestoneProgress.learnerId, userId)] : [])
            )
          )
          .orderBy(desc(projectMilestoneProgress.updatedAt))
      : [];
  const portfolioEntryRows =
    role === "learner" && projectGroupIds.length > 0
      ? await getDb()
          .select({
            id: portfolioEntries.id,
            submissionId: portfolioEntries.submissionId,
            reflection: portfolioEntries.reflection,
            evidenceUrl: portfolioEntries.evidenceUrl,
            isPublic: portfolioEntries.isPublic,
            updatedAt: portfolioEntries.updatedAt,
          })
          .from(portfolioEntries)
          .innerJoin(
            projectSubmissions,
            eq(portfolioEntries.submissionId, projectSubmissions.id)
          )
          .where(
            and(
              eq(portfolioEntries.learnerId, userId),
              inArray(projectSubmissions.projectGroupId, projectGroupIds),
              eq(projectSubmissions.status, "approved")
            )
          )
          .orderBy(desc(portfolioEntries.updatedAt))
      : [];

  return {
    courses: activeMemberships,
    resources: [...latestResources.values()]
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.createdAt.getTime() - b.createdAt.getTime() ||
          a.title.localeCompare(b.title)
      )
      .map(({ storageKey, ...resource }) => resource),
    resourceProgress: resourceProgressRows,
    classSessions: classSessionRows,
    sessionAttendance: sessionAttendanceRows,
    announcements: visibleAnnouncements.map((announcement) => ({
      id: announcement.id,
      cohortId: announcement.cohortId,
      classGroupId: announcement.classGroupId,
      title: announcement.title,
      body: announcement.body,
      publishedAt: announcement.publishedAt,
      createdAt: announcement.createdAt,
      mentioned: announcement.mentionedUserIds.includes(userId),
    })),
    groupLearners,
    projectGroups: projectGroupRows,
    projectSubmissions: projectSubmissionRows,
    groupDeliverables: groupDeliverableRows,
    groupDeliverableVersions: groupDeliverableVersionRows,
    projectMilestones: milestoneRows,
    milestoneProgress: milestoneProgressRows,
    portfolioEntries: portfolioEntryRows,
  };
}

export async function learnerCanSubmitProject(userId: string, projectGroupId: string) {
  const now = new Date();
  const [membership] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.projectGroupId, projectGroupId),
        eq(memberships.role, "learner"),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .limit(1);
  return Boolean(membership);
}

export async function instructorCanAccessProjectGroup(
  userId: string,
  projectGroupId: string
) {
  const now = new Date();
  const [assignment] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.projectGroupId, projectGroupId),
        inArray(memberships.role, ["trainer", "assessor", "supervisor"]),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .limit(1);
  return Boolean(assignment);
}

export async function getProjectGroupMessages(projectGroupId: string) {
  const messages = await getDb()
    .select({
      id: projectGroupMessages.id,
      projectGroupId: projectGroupMessages.projectGroupId,
      authorId: projectGroupMessages.authorId,
      authorName: users.fullName,
      body: projectGroupMessages.body,
      mentionedUserIds: projectGroupMessages.mentionedUserIds,
      createdAt: projectGroupMessages.createdAt,
    })
    .from(projectGroupMessages)
    .innerJoin(users, eq(projectGroupMessages.authorId, users.id))
    .where(eq(projectGroupMessages.projectGroupId, projectGroupId))
    .orderBy(desc(projectGroupMessages.createdAt), desc(projectGroupMessages.id))
    .limit(100);
  return messages.reverse();
}

export async function createProjectGroupMessage(input: {
  projectGroupId: string;
  authorId: string;
  body: string;
  mentionedUserIds: string[];
}) {
  const [message] = await getDb()
    .insert(projectGroupMessages)
    .values(input)
    .returning();
  return message;
}

export async function getProjectGroupRecipients(projectGroupId: string) {
  const now = new Date();
  return getDb()
    .selectDistinct({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.projectGroupId, projectGroupId),
        inArray(memberships.role, ["learner", "trainer", "assessor", "supervisor"]),
        eq(users.accountState, "active"),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .orderBy(asc(users.fullName), asc(users.id));
}

export async function createProjectMilestone(input: {
  rubricId?: string | null;
  projectGroupId: string;
  title: string;
  description: string | null;
  dueAt: Date | null;
  createdBy: string;
}) {
  const [milestone] = await getDb()
    .insert(projectMilestones)
    .values(input)
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.createdBy,
    action: "project_milestone.created",
    entityType: "project_milestone",
    entityId: milestone.id,
    metadata: { projectGroupId: input.projectGroupId },
  });
  return milestone;
}

export async function updateProjectMilestoneProgress(input: {
  milestoneId: string;
  learnerId: string;
  status: "not_started" | "in_progress" | "completed";
  note: string | null;
}) {
  const [progress] = await getDb()
    .insert(projectMilestoneProgress)
    .values({
      ...input,
      completedAt: input.status === "completed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [projectMilestoneProgress.milestoneId, projectMilestoneProgress.learnerId],
      set: {
        status: input.status,
        note: input.note,
        completedAt: input.status === "completed" ? new Date() : null,
        updatedAt: new Date(),
      },
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.learnerId,
    action: "project_milestone_progress.updated",
    entityType: "project_milestone_progress",
    entityId: progress.id,
    metadata: { milestoneId: input.milestoneId, status: input.status },
  });
  return progress;
}

export async function getProjectMilestone(id: string) {
  const [milestone] = await getDb()
    .select()
    .from(projectMilestones)
    .where(eq(projectMilestones.id, id))
    .limit(1);
  return milestone ?? null;
}

export async function getGroupDeliverableForMilestone(
  projectGroupId: string,
  milestoneId: string
) {
  const [deliverable] = await getDb()
    .select()
    .from(groupDeliverables)
    .where(
      and(
        eq(groupDeliverables.projectGroupId, projectGroupId),
        eq(groupDeliverables.milestoneId, milestoneId)
      )
    )
    .limit(1);
  return deliverable ?? null;
}

export async function getGroupDeliverable(id: string) {
  const [deliverable] = await getDb()
    .select()
    .from(groupDeliverables)
    .where(eq(groupDeliverables.id, id))
    .limit(1);
  return deliverable ?? null;
}

export async function saveGroupDeliverable(input: {
  projectGroupId: string;
  milestoneId: string;
  learnerId: string;
  title: string;
  summary: string;
  url: string;
}) {
  const now = new Date();
  const [created] = await getDb()
    .insert(groupDeliverables)
    .values({
      projectGroupId: input.projectGroupId,
      milestoneId: input.milestoneId,
      submittedBy: input.learnerId,
      title: input.title,
      summary: input.summary,
      url: input.url,
      submittedAt: now,
    })
    .onConflictDoNothing({
      target: [groupDeliverables.projectGroupId, groupDeliverables.milestoneId],
    })
    .returning();

  let deliverable = created;
  if (!deliverable) {
    const [updated] = await getDb()
      .update(groupDeliverables)
      .set({
        submittedBy: input.learnerId,
        title: input.title,
        summary: input.summary,
        url: input.url,
        status: "submitted",
        reviewerFeedback: null,
        reviewedBy: null,
        reviewedAt: null,
        version: sql`${groupDeliverables.version} + 1`,
        submittedAt: now,
      })
      .where(
        and(
          eq(groupDeliverables.projectGroupId, input.projectGroupId),
          eq(groupDeliverables.milestoneId, input.milestoneId),
          ne(groupDeliverables.status, "accepted")
        )
      )
      .returning();
    deliverable = updated;
  }
  if (!deliverable) return null;

  await getDb().insert(groupDeliverableVersions).values({
    deliverableId: deliverable.id,
    version: deliverable.version,
    title: input.title,
    summary: input.summary,
    url: input.url,
    submittedBy: input.learnerId,
  });
  await getDb().insert(auditEvents).values({
    actorId: input.learnerId,
    action: "group_deliverable.submitted",
    entityType: "group_deliverable",
    entityId: deliverable.id,
    metadata: {
      projectGroupId: input.projectGroupId,
      milestoneId: input.milestoneId,
      version: deliverable.version,
    },
  });
  return deliverable;
}

export async function reviewGroupDeliverable(input: {
  id: string;
  reviewerId: string;
  status: "changes_requested" | "accepted";
  feedback: string | null;
}) {
  const [deliverable] = await getDb()
    .update(groupDeliverables)
    .set({
      status: input.status,
      reviewerFeedback: input.feedback,
      reviewedBy: input.reviewerId,
      reviewedAt: new Date(),
    })
    .where(
      and(
        eq(groupDeliverables.id, input.id),
        ne(groupDeliverables.status, "accepted")
      )
    )
    .returning();
  if (!deliverable) return null;
  await getDb().insert(auditEvents).values({
    actorId: input.reviewerId,
    action: `group_deliverable.${input.status}`,
    entityType: "group_deliverable",
    entityId: deliverable.id,
    metadata: { version: deliverable.version },
  });
  return deliverable;
}

export async function getProjectSubmissionForLearner(
  projectGroupId: string,
  learnerId: string
) {
  const [submission] = await getDb()
    .select()
    .from(projectSubmissions)
    .where(
      and(
        eq(projectSubmissions.projectGroupId, projectGroupId),
        eq(projectSubmissions.learnerId, learnerId)
      )
    )
    .limit(1);
  return submission ?? null;
}

export async function saveProjectSubmission(input: {
  projectGroupId: string;
  learnerId: string;
  title: string;
  summary: string;
  url: string;
}) {
  const [submission] = await getDb()
    .insert(projectSubmissions)
    .values(input)
    .onConflictDoUpdate({
      target: [projectSubmissions.projectGroupId, projectSubmissions.learnerId],
      set: {
        title: input.title,
        summary: input.summary,
        url: input.url,
        status: "submitted",
        reviewerFeedback: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: new Date(),
      },
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.learnerId,
    action: "project_submission.submitted",
    entityType: "project_submission",
    entityId: submission.id,
    metadata: { projectGroupId: input.projectGroupId },
  });
  return submission;
}

export async function getProjectSubmission(id: string) {
  const [submission] = await getDb()
    .select()
    .from(projectSubmissions)
    .where(eq(projectSubmissions.id, id))
    .limit(1);
  return submission ?? null;
}

export async function savePortfolioEntry(input: {
  submissionId: string;
  learnerId: string;
  reflection: string;
  evidenceUrl: string | null;
  isPublic: boolean;
}) {
  const [entry] = await getDb()
    .insert(portfolioEntries)
    .values({ ...input, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: portfolioEntries.submissionId,
      set: {
        reflection: input.reflection,
        evidenceUrl: input.evidenceUrl,
        isPublic: input.isPublic,
        updatedAt: new Date(),
      },
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.learnerId,
    action: "portfolio_entry.updated",
    entityType: "portfolio_entry",
    entityId: entry.id,
    metadata: { submissionId: input.submissionId, isPublic: input.isPublic },
  });
  return entry;
}

export async function getPublicPortfolio(learnerId: string) {
  const entries = await getDb()
    .select({
      learnerName: users.fullName,
      title: projectSubmissions.title,
      summary: projectSubmissions.summary,
      projectUrl: projectSubmissions.url,
      reflection: portfolioEntries.reflection,
      evidenceUrl: portfolioEntries.evidenceUrl,
      approvedAt: projectSubmissions.reviewedAt,
    })
    .from(portfolioEntries)
    .innerJoin(
      projectSubmissions,
      eq(portfolioEntries.submissionId, projectSubmissions.id)
    )
    .innerJoin(users, eq(portfolioEntries.learnerId, users.id))
    .where(
      and(
        eq(portfolioEntries.learnerId, learnerId),
        eq(portfolioEntries.isPublic, true),
        eq(projectSubmissions.status, "approved"),
        eq(users.accountState, "active")
      )
    )
    .orderBy(desc(portfolioEntries.updatedAt));
  if (entries.length === 0) return null;
  return { learnerName: entries[0].learnerName, entries };
}

export async function instructorCanReviewProjectGroup(
  userId: string,
  projectGroupId: string
) {
  const now = new Date();
  const [assignment] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.projectGroupId, projectGroupId),
        inArray(memberships.role, ["supervisor", "assessor"]),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .limit(1);
  return Boolean(assignment);
}

export async function reviewProjectSubmission(input: {
  id: string;
  reviewerId: string;
  status: "revision_requested" | "approved";
  feedback: string | null;
}) {
  const [submission] = await getDb()
    .update(projectSubmissions)
    .set({
      status: input.status,
      reviewerFeedback: input.feedback,
      reviewedBy: input.reviewerId,
      reviewedAt: new Date(),
    })
    .where(eq(projectSubmissions.id, input.id))
    .returning();
  if (!submission) return null;
  await getDb().insert(auditEvents).values({
    actorId: input.reviewerId,
    action: `project_submission.${input.status}`,
    entityType: "project_submission",
    entityId: submission.id,
  });
  return submission;
}

export async function instructorCanManageClassGroup(userId: string, classGroupId: string) {
  const [assignment] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.classGroupId, classGroupId),
        inArray(memberships.role, ["trainer", "assessor"]),
        lte(memberships.startAt, new Date()),
        or(isNull(memberships.endAt), gt(memberships.endAt, new Date()))
      )
    )
    .limit(1);
  return Boolean(assignment);
}

export async function getClassSession(sessionId: string) {
  const [session] = await getDb()
    .select()
    .from(classSessions)
    .where(eq(classSessions.id, sessionId))
    .limit(1);
  return session ?? null;
}

export async function classGroupBelongsToCohort(
  classGroupId: string,
  cohortId: string
) {
  const [group] = await getDb()
    .select({ id: classGroups.id })
    .from(classGroups)
    .where(
      and(
        eq(classGroups.id, classGroupId),
        eq(classGroups.cohortId, cohortId)
      )
    )
    .limit(1);
  return Boolean(group);
}

export async function createClassSession(input: {
  cohortId: string;
  classGroupId: string;
  title: string;
  description: string | null;
  startsAt: Date;
  endsAt: Date;
  meetingUrl: string | null;
  location: string | null;
  createdBy: string;
}) {
  const [session] = await getDb()
    .insert(classSessions)
    .values(input)
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.createdBy,
    action: "class_session.created",
    entityType: "class_session",
    entityId: session.id,
    metadata: {
      cohortId: input.cohortId,
      classGroupId: input.classGroupId,
      startsAt: input.startsAt.toISOString(),
      endsAt: input.endsAt.toISOString(),
    },
  });
  return session;
}

export async function isActiveLearnerInClassGroup(
  learnerId: string,
  classGroupId: string
) {
  const now = new Date();
  const [membership] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.userId, learnerId),
        eq(memberships.classGroupId, classGroupId),
        eq(memberships.role, "learner"),
        eq(users.accountState, "active"),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    )
    .limit(1);
  return Boolean(membership);
}

export async function saveClassSessionAttendance(input: {
  sessionId: string;
  learnerId: string;
  status: "present" | "absent" | "excused" | null;
  markedBy: string;
}) {
  let attendance: typeof classSessionAttendance.$inferSelect | null = null;
  if (input.status === null) {
    const [deleted] = await getDb()
      .delete(classSessionAttendance)
      .where(
        and(
          eq(classSessionAttendance.sessionId, input.sessionId),
          eq(classSessionAttendance.learnerId, input.learnerId)
        )
      )
      .returning({ id: classSessionAttendance.id });
    if (!deleted) return null;
  } else {
    const [saved] = await getDb()
      .insert(classSessionAttendance)
      .values({
        sessionId: input.sessionId,
        learnerId: input.learnerId,
        status: input.status,
        markedBy: input.markedBy,
        markedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          classSessionAttendance.sessionId,
          classSessionAttendance.learnerId,
        ],
        set: {
          status: input.status,
          markedBy: input.markedBy,
          markedAt: new Date(),
        },
      })
      .returning();
    attendance = saved ?? null;
    if (!attendance) return null;
  }
  await getDb().insert(auditEvents).values({
    actorId: input.markedBy,
    action: "class_session.attendance_updated",
    entityType: "class_session",
    entityId: input.sessionId,
    metadata: {
      learnerId: input.learnerId,
      status: input.status,
    },
  });
  return attendance;
}

export async function getResourceVersion(resourceId: string) {
  const [resource] = await getDb()
    .select()
    .from(learningResources)
    .where(eq(learningResources.id, resourceId))
    .limit(1);
  return resource ?? null;
}

export async function getLearningResourceForDownload(
  resourceId: string,
  userId: string,
  role: "learner" | "instructor" | "admin"
) {
  const resource = await getResourceVersion(resourceId);
  if (!resource) return null;

  if (role === "admin") return resource;
  if (role === "instructor") {
    if (
      !resource.classGroupId ||
      !(await instructorCanManageClassGroup(userId, resource.classGroupId))
    ) {
      return null;
    }
    return resource;
  }

  const now = new Date();
  if (!resource.published || resource.releaseAt > now) return null;
  const latest = await getDb()
    .select({ id: learningResources.id })
    .from(learningResources)
    .where(eq(learningResources.resourceKey, resource.resourceKey))
    .orderBy(desc(learningResources.version))
    .limit(1);
  if (latest[0]?.id !== resource.id) return null;

  const conditions = [
    eq(memberships.userId, userId),
    eq(memberships.cohortId, resource.cohortId),
    eq(memberships.role, "learner"),
    lte(memberships.startAt, now),
    or(isNull(memberships.endAt), gt(memberships.endAt, now)),
  ];
  if (resource.classGroupId) {
    conditions.push(eq(memberships.classGroupId, resource.classGroupId));
  }
  const [membership] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(...conditions))
    .limit(1);
  return membership ? resource : null;
}

export async function getLearningResourceUploadSession(
  uploadId: string,
  uploadedBy: string
) {
  const [session] = await getDb()
    .select()
    .from(learningResourceUploads)
    .where(
      and(
        eq(learningResourceUploads.id, uploadId),
        eq(learningResourceUploads.uploadedBy, uploadedBy)
      )
    )
    .limit(1);
  return session ?? null;
}

export async function getExpiredLearningResourceUploadSessions(now: Date) {
  return getDb()
    .select()
    .from(learningResourceUploads)
    .where(lte(learningResourceUploads.expiresAt, now));
}

export async function deleteLearningResourceUploadSession(uploadId: string) {
  await getDb()
    .delete(learningResourceUploads)
    .where(eq(learningResourceUploads.id, uploadId));
}

export async function createLearningResourceUploadSession(input: {
  id: string;
  objectKey: string;
  uploadedBy: string;
  storageProvider: "cloudinary" | "r2";
  storageResourceType: string;
  cohortId: string;
  classGroupId: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  expiresAt: Date;
}) {
  const [session] = await getDb()
    .insert(learningResourceUploads)
    .values(input)
    .returning();
  return session;
}

export async function getLearningResourceStorageBytes(now: Date) {
  const [resources] = await getDb()
    .select({
      bytes: sql<string>`coalesce(sum(${learningResources.sizeBytes}), 0)`,
    })
    .from(learningResources)
    .where(isNotNull(learningResources.sizeBytes));
  const [uploads] = await getDb()
    .select({
      bytes: sql<string>`coalesce(sum(${learningResourceUploads.sizeBytes}), 0)`,
    })
    .from(learningResourceUploads)
    .where(gt(learningResourceUploads.expiresAt, now));
  return Number(resources?.bytes ?? 0) + Number(uploads?.bytes ?? 0);
}

export async function getResourceByUploadSessionId(uploadSessionId: string) {
  const [resource] = await getDb()
    .select()
    .from(learningResources)
    .where(eq(learningResources.uploadSessionId, uploadSessionId))
    .limit(1);
  return resource ?? null;
}

export async function setLearningResourceProgress(
  learnerId: string,
  resourceId: string,
  completed: boolean
) {
  const [selectedResource] = await getDb()
    .select()
    .from(learningResources)
    .where(eq(learningResources.id, resourceId))
    .limit(1);
  if (!selectedResource) return null;

  const [latestResource] = await getDb()
    .select()
    .from(learningResources)
    .where(eq(learningResources.resourceKey, selectedResource.resourceKey))
    .orderBy(desc(learningResources.version))
    .limit(1);
  const now = new Date();
  if (
    !latestResource ||
    latestResource.id !== selectedResource.id ||
    !latestResource.published ||
    latestResource.releaseAt > now
  ) {
    return null;
  }

  const membershipConditions = [
    eq(memberships.userId, learnerId),
    eq(memberships.cohortId, latestResource.cohortId),
    eq(memberships.role, "learner"),
    lte(memberships.startAt, now),
    or(isNull(memberships.endAt), gt(memberships.endAt, now)),
  ];
  if (latestResource.classGroupId) {
    membershipConditions.push(eq(memberships.classGroupId, latestResource.classGroupId));
  }
  const [membership] = await getDb()
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(...membershipConditions))
    .limit(1);
  if (!membership) return null;

  const [progress] = await getDb()
    .insert(learningResourceProgress)
    .values({
      resourceId: latestResource.id,
      learnerId,
      completedAt: completed ? now : null,
    })
    .onConflictDoUpdate({
      target: [
        learningResourceProgress.learnerId,
        learningResourceProgress.resourceId,
      ],
      set: {
        completedAt: completed ? now : null,
        updatedAt: now,
      },
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: learnerId,
    action: "learning_resource.progress_updated",
    entityType: "learning_resource",
    entityId: latestResource.id,
    metadata: {
      resourceId: latestResource.id,
      completed,
    },
  });
  return progress;
}

export async function createLearningResource(
  input: Omit<typeof learningResources.$inferInsert, "id" | "resourceKey" | "version">,
  resourceKey: string
) {
  // New lessons go to the end of the cohort's lesson order.
  const [last] = await getDb()
    .select({ max: sql<number>`coalesce(max(${learningResources.sortOrder}), 0)` })
    .from(learningResources)
    .where(eq(learningResources.cohortId, input.cohortId));
  const [resource] = await getDb()
    .insert(learningResources)
    .values({ ...input, resourceKey, version: 1, sortOrder: Number(last?.max ?? 0) + 10 })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.authorId,
    action: "learning_resource.created",
    entityType: "learning_resource",
    entityId: resource.id,
  });
  return resource;
}

export async function createLearningResourceVersion(
  previous: typeof learningResources.$inferSelect,
  changeNote: string | undefined,
  asset: {
    url: string | null;
    storageKey?: string | null;
    storageProvider?: "cloudinary" | "r2" | null;
    storageResourceType?: string | null;
    fileName?: string | null;
    contentType?: string | null;
    sizeBytes?: number | null;
    uploadSessionId?: string | null;
  }
) {
  const [latest] = await getDb()
    .select({ version: learningResources.version })
    .from(learningResources)
    .where(eq(learningResources.resourceKey, previous.resourceKey))
    .orderBy(desc(learningResources.version))
    .limit(1);
  const [resource] = await getDb()
    .insert(learningResources)
    .values({
      resourceKey: previous.resourceKey,
      version: (latest?.version ?? previous.version) + 1,
      cohortId: previous.cohortId,
      classGroupId: previous.classGroupId,
      module: previous.module,
      title: previous.title,
      description: previous.description,
      kind: previous.kind,
      url: asset.url,
      storageKey: asset.storageKey ?? null,
      storageProvider: asset.storageProvider ?? null,
      storageResourceType: asset.storageResourceType ?? null,
      fileName: asset.fileName ?? null,
      contentType: asset.contentType ?? null,
      sizeBytes: asset.sizeBytes ?? null,
      uploadSessionId: asset.uploadSessionId ?? null,
      required: previous.required,
      sortOrder: previous.sortOrder,
      releaseAt: previous.releaseAt,
      published: previous.published,
      changeNote: changeNote ?? null,
      authorId: previous.authorId,
    })
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: previous.authorId,
    action: "learning_resource.version_created",
    entityType: "learning_resource",
    entityId: resource.id,
    metadata: { resourceKey: previous.resourceKey, version: resource.version },
  });
  return resource;
}

export async function createLearningAnnouncement(input: {
  cohortId: string;
  classGroupId: string | null;
  title: string;
  body: string;
  mentionedUserIds: string[];
  authorId: string;
}) {
  const [announcement] = await getDb()
    .insert(learningAnnouncements)
    .values(input)
    .returning();
  await getDb().insert(auditEvents).values({
    actorId: input.authorId,
    action: "learning_announcement.published",
    entityType: "learning_announcement",
    entityId: announcement.id,
    metadata: {
      cohortId: input.cohortId,
      classGroupId: input.classGroupId,
      mentionCount: input.mentionedUserIds.length,
    },
  });
  return announcement;
}

export async function getLearningAnnouncementRecipients(
  cohortId: string,
  classGroupId: string | null
): Promise<Array<{ userId: string; email: string }>> {
  const now = new Date();
  const conditions = [
    eq(memberships.cohortId, cohortId),
    eq(memberships.role, "learner"),
    eq(users.accountState, "active"),
    lte(memberships.startAt, now),
    or(isNull(memberships.endAt), gt(memberships.endAt, now)),
  ];
  if (classGroupId) conditions.push(eq(memberships.classGroupId, classGroupId));

  const rows = await getDb()
    .selectDistinct({ userId: users.id, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(and(...conditions))
    .orderBy(asc(users.id));
  return rows;
}

/**
 * Saves a new lesson order for one class group. The group's existing position numbers are
 * reused (re-assigned in the new order), so lessons keep their place relative to cohort-wide
 * resources. The list must contain exactly the group's resources.
 */
export async function reorderClassGroupResources(input: {
  classGroupId: string;
  resourceKeys: string[];
  actorId: string;
}): Promise<{ ok: true } | { ok: false; reason: "mismatch" }> {
  const db = getDb();
  const rows = await db
    .select({
      resourceKey: learningResources.resourceKey,
      sortOrder: learningResources.sortOrder,
      createdAt: learningResources.createdAt,
    })
    .from(learningResources)
    .where(eq(learningResources.classGroupId, input.classGroupId));
  const current = new Map<string, number>();
  for (const row of rows) {
    const existing = current.get(row.resourceKey);
    current.set(row.resourceKey, existing === undefined ? row.sortOrder : Math.max(existing, row.sortOrder));
  }
  const unique = new Set(input.resourceKeys);
  if (
    unique.size !== input.resourceKeys.length ||
    unique.size !== current.size ||
    input.resourceKeys.some((key) => !current.has(key))
  ) {
    return { ok: false, reason: "mismatch" };
  }
  if (input.resourceKeys.length === 0) return { ok: true };

  const slots = [...current.values()].sort((a, b) => a - b);
  for (let i = 1; i < slots.length; i += 1) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;

  const cases = input.resourceKeys.map(
    (key, index) => sql`when ${learningResources.resourceKey} = ${key}::uuid then ${slots[index]}::int`
  );
  await db
    .update(learningResources)
    .set({ sortOrder: sql`case ${sql.join(cases, sql` `)} end` })
    .where(
      and(
        eq(learningResources.classGroupId, input.classGroupId),
        inArray(learningResources.resourceKey, input.resourceKeys)
      )
    );
  await db.insert(auditEvents).values({
    actorId: input.actorId,
    action: "learning_resource.reordered",
    entityType: "class_group",
    entityId: input.classGroupId,
  });
  return { ok: true };
}
