import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { auditEvents, getDb, passwordResetTokens, users } from "../db";

const RESET_TTL_MS = 60 * 60 * 1000;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Only active accounts can reset. Returns null for unknown or inactive emails. */
export async function findResettableUser(email: string) {
  const [user] = await getDb()
    .select({ id: users.id, email: users.email, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.email, email), eq(users.accountState, "active")))
    .limit(1);
  return user ?? null;
}

/** Cancels the user's older open links, then issues a new one. Returns the raw token for the email. */
export async function issueResetToken(userId: string): Promise<string> {
  const db = getDb();
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  const token = randomBytes(32).toString("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  });
  return token;
}

/**
 * Single-use: the UPDATE only matches an unused, unexpired token, so two requests with the same
 * link cannot both succeed. Returns the user, or null if the link is invalid, used or expired.
 */
export async function consumeResetToken(token: string) {
  const [row] = await getDb()
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.tokenHash, sha256(token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date())
      )
    )
    .returning({ userId: passwordResetTokens.userId });
  if (!row) return null;
  const [user] = await getDb()
    .select({ id: users.id, email: users.email, fullName: users.fullName })
    .from(users)
    .where(eq(users.id, row.userId))
    .limit(1);
  return user ?? null;
}

export async function setPasswordHash(userId: string, passwordHash: string): Promise<void> {
  const db = getDb();
  await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
  // Any other reset links issued before this change stop working.
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  await db.insert(auditEvents).values({
    actorId: userId,
    action: "auth.password_reset",
    entityType: "user",
    entityId: userId,
  });
}
