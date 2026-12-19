import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDb, memberships, notifications, projectGroups } from "../db";

export async function listNotifications(userId: string, limit = 30) {
  const db = getDb();
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  const [unread] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return { notifications: rows, unreadCount: Number(unread?.count ?? 0) };
}

export async function markNotificationRead(userId: string, id: string) {
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId), isNull(notifications.readAt)));
}

export async function markAllNotificationsRead(userId: string) {
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

/** Active learners and staff of a project group, for addressing notifications. */
export async function getProjectGroupParticipants(projectGroupId: string) {
  const db = getDb();
  const now = new Date();
  const [group] = await db
    .select({ name: projectGroups.name })
    .from(projectGroups)
    .where(eq(projectGroups.id, projectGroupId))
    .limit(1);
  const rows = await db
    .select({ userId: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.projectGroupId, projectGroupId),
        inArray(memberships.role, ["learner", "trainer", "assessor", "supervisor"]),
        lte(memberships.startAt, now),
        or(isNull(memberships.endAt), gt(memberships.endAt, now))
      )
    );
  return {
    groupName: group?.name ?? "your project group",
    learnerIds: [...new Set(rows.filter((r) => r.role === "learner").map((r) => r.userId))],
    staffIds: [...new Set(rows.filter((r) => r.role !== "learner").map((r) => r.userId))],
  };
}
