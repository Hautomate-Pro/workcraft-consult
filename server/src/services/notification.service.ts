import { sql } from "drizzle-orm";
import { getDb, notifications } from "../db";

export type NotifyInput = {
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
  /** Identifies the event. The same (user, type, refKey) is only notified once. */
  refKey: string;
  /** When true, a repeat of the same event replaces the old notification and marks it unread again. */
  refresh?: boolean;
};

/** Creates in-app notifications. Never throws: a failed notification must not break the action behind it. */
export async function notifyUsers(userIds: string[], input: NotifyInput): Promise<string[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  try {
    const insert = getDb()
      .insert(notifications)
      .values(
        ids.map((userId) => ({
          userId,
          type: input.type,
          title: input.title.slice(0, 200),
          body: input.body ? input.body.slice(0, 500) : null,
          link: input.link ?? null,
          refKey: input.refKey,
        }))
      );
    const rows = input.refresh
      ? await insert
          .onConflictDoUpdate({
            target: [notifications.userId, notifications.type, notifications.refKey],
            set: {
              title: sql`excluded.title`,
              body: sql`excluded.body`,
              link: sql`excluded.link`,
              createdAt: sql`now()`,
              readAt: null,
            },
          })
          .returning({ userId: notifications.userId })
      : await insert.onConflictDoNothing().returning({ userId: notifications.userId });
    return rows.map((row) => row.userId);
  } catch (error) {
    console.error("Notification write failed:", error);
    return [];
  }
}

export const snippet = (text: string, max = 140) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};
