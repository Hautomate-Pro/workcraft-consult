import { and, between, eq, gt, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import {
  cohorts,
  getDb,
  groupDeliverables,
  jobRuns,
  memberships,
  notifications,
  projectGroups,
  projectMilestoneProgress,
  projectMilestones,
  users,
} from "../db";
import { sendDeadlineReminderEmail } from "./email.service";
import { notifyUsers } from "./notification.service";

const JOB = "deadline_reminders";
const MIN_INTERVAL_MS = 60 * 60 * 1000;
const DUE_SOON_MS = 48 * 60 * 60 * 1000;
const OVERDUE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_EMAILS_PER_RUN = 200;

/** Runs the sweep at most once an hour, claimed atomically so concurrent requests do not repeat it. */
export async function maybeRunReminders(): Promise<void> {
  const claimed = await getDb()
    .insert(jobRuns)
    .values({ name: JOB })
    .onConflictDoUpdate({
      target: jobRuns.name,
      set: { lastRunAt: new Date() },
      setWhere: lt(jobRuns.lastRunAt, new Date(Date.now() - MIN_INTERVAL_MS)),
    })
    .returning({ name: jobRuns.name });
  if (claimed.length === 0) return;
  await runDeadlineReminders();
}

export async function runDeadlineReminders(now = new Date()): Promise<{ reminded: number; overdue: number }> {
  const db = getDb();
  const milestones = await db
    .select({
      id: projectMilestones.id,
      title: projectMilestones.title,
      dueAt: projectMilestones.dueAt,
      projectGroupId: projectMilestones.projectGroupId,
      groupName: projectGroups.name,
    })
    .from(projectMilestones)
    .innerJoin(projectGroups, eq(projectGroups.id, projectMilestones.projectGroupId))
    .innerJoin(cohorts, eq(cohorts.id, projectGroups.cohortId))
    .where(
      and(
        isNotNull(projectMilestones.dueAt),
        between(projectMilestones.dueAt, new Date(now.getTime() - OVERDUE_WINDOW_MS), new Date(now.getTime() + DUE_SOON_MS)),
        eq(cohorts.status, "active")
      )
    );
  if (milestones.length === 0) return { reminded: 0, overdue: 0 };

  const milestoneIds = milestones.map((m) => m.id);
  const groupIds = [...new Set(milestones.map((m) => m.projectGroupId))];

  const covered = new Set(
    (
      await db
        .select({ milestoneId: groupDeliverables.milestoneId })
        .from(groupDeliverables)
        .where(and(inArray(groupDeliverables.milestoneId, milestoneIds), inArray(groupDeliverables.status, ["submitted", "accepted"])))
    ).map((row) => row.milestoneId)
  );
  const done = new Set(
    (
      await db
        .select({ milestoneId: projectMilestoneProgress.milestoneId, learnerId: projectMilestoneProgress.learnerId })
        .from(projectMilestoneProgress)
        .where(and(inArray(projectMilestoneProgress.milestoneId, milestoneIds), eq(projectMilestoneProgress.status, "completed")))
    ).map((row) => `${row.milestoneId}:${row.learnerId}`)
  );
  const learners = await db
    .select({ userId: memberships.userId, projectGroupId: memberships.projectGroupId, email: users.email, fullName: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        inArray(memberships.projectGroupId, groupIds),
        eq(memberships.role, "learner"),
        eq(users.accountState, "active"),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    );

  let reminded = 0;
  let overdue = 0;
  let emails = 0;
  for (const milestone of milestones) {
    if (!milestone.dueAt || covered.has(milestone.id)) continue;
    const isOverdue = milestone.dueAt.getTime() <= now.getTime();
    const targets = learners.filter(
      (l) => l.projectGroupId === milestone.projectGroupId && !done.has(`${milestone.id}:${l.userId}`)
    );
    if (targets.length === 0) continue;
    const created = await notifyUsers(
      targets.map((l) => l.userId),
      {
        type: isOverdue ? "overdue" : "deadline_reminder",
        title: isOverdue ? `Overdue: ${milestone.title}` : `Due soon: ${milestone.title}`,
        body: `${milestone.groupName} · ${isOverdue ? "was due" : "due"} ${milestone.dueAt.toUTCString()}`,
        link: "/dashboard",
        refKey: milestone.id,
      }
    );
    if (isOverdue) overdue += created.length;
    else reminded += created.length;
    if (isOverdue) continue;
    // Email only people who were just notified for the first time.
    for (const learner of targets.filter((l) => created.includes(l.userId))) {
      if (emails >= MAX_EMAILS_PER_RUN) break;
      emails += 1;
      try {
        await sendDeadlineReminderEmail({
          email: learner.email,
          fullName: learner.fullName,
          milestoneTitle: milestone.title,
          projectGroupName: milestone.groupName,
          dueAt: milestone.dueAt,
        });
      } catch (error) {
        console.error("Deadline reminder email failed:", error);
      }
    }
  }
  return { reminded, overdue };
}

export async function countNotifications() {
  return (await getDb().select({ id: notifications.id }).from(notifications)).length;
}
