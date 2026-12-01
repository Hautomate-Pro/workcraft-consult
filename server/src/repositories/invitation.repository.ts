import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { accountInvitations, auditEvents, getDb, users } from "../db";

const INVITATION_LIFETIME_DAYS = 7;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInvitation(actorId: string, email: string) {
  const [existingUser] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existingUser) return { error: "account_exists" as const };

  const now = new Date();
  const revokedRows = await getDb()
    .update(accountInvitations)
    .set({ revokedAt: now })
    .where(
      and(
        eq(accountInvitations.email, email),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt)
      )
    )
    .returning({ id: accountInvitations.id });

  for (const row of revokedRows) {
    await getDb().insert(auditEvents).values({
      actorId,
      action: "invitation.revoked",
      entityType: "account_invitation",
      entityId: row.id,
      reason: "Replaced by a new invitation.",
    });
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(now.getTime() + INVITATION_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
  const [invitation] = await getDb()
    .insert(accountInvitations)
    .values({
      email,
      tokenHash: hashToken(token),
      invitedBy: actorId,
      expiresAt,
    })
    .onConflictDoNothing()
    .returning({
      id: accountInvitations.id,
      email: accountInvitations.email,
      expiresAt: accountInvitations.expiresAt,
    });

  if (!invitation) return { error: "active_invitation_exists" as const };

  await getDb().insert(auditEvents).values({
    actorId,
    action: "invitation.created",
    entityType: "account_invitation",
    entityId: invitation.id,
    metadata: { email: invitation.email, expiresAt: invitation.expiresAt.toISOString() },
  });

  return { invitation, token };
}

export async function listInvitations() {
  return getDb()
    .select({
      id: accountInvitations.id,
      email: accountInvitations.email,
      createdAt: accountInvitations.createdAt,
      expiresAt: accountInvitations.expiresAt,
      acceptedAt: accountInvitations.acceptedAt,
      revokedAt: accountInvitations.revokedAt,
    })
    .from(accountInvitations)
    .orderBy(desc(accountInvitations.createdAt))
    .limit(1000);
}

export async function findInvitation(token: string) {
  const [invitation] = await getDb()
    .select({
      email: accountInvitations.email,
      expiresAt: accountInvitations.expiresAt,
    })
    .from(accountInvitations)
    .where(
      and(
        eq(accountInvitations.tokenHash, hashToken(token)),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt),
        gt(accountInvitations.expiresAt, new Date())
      )
    )
    .limit(1);
  return invitation ?? null;
}

export async function registerInvitedUser(input: {
  token: string;
  email: string;
  fullName: string;
  passwordHash: string;
}): Promise<boolean> {
  const tokenHash = hashToken(input.token);
  const result = await getDb().execute<{ id: string }>(sql`
    WITH eligible_invitation AS (
      SELECT ${accountInvitations.id} AS id, ${accountInvitations.email} AS email
      FROM ${accountInvitations}
      WHERE ${accountInvitations.tokenHash} = ${tokenHash}
        AND ${accountInvitations.email} = ${input.email}
        AND ${accountInvitations.acceptedAt} IS NULL
        AND ${accountInvitations.revokedAt} IS NULL
        AND ${accountInvitations.expiresAt} > NOW()
      FOR UPDATE
    ),
    created_user AS (
      INSERT INTO ${users} ("full_name", "email", "password_hash")
      SELECT ${input.fullName}, eligible_invitation.email, ${input.passwordHash}
      FROM eligible_invitation
      ON CONFLICT ("email") DO NOTHING
      RETURNING "id" AS id
    ),
    consumed_invitation AS (
      UPDATE ${accountInvitations}
      SET "accepted_at" = NOW()
      WHERE ${accountInvitations.id} = (SELECT id FROM eligible_invitation)
        AND EXISTS (SELECT 1 FROM created_user)
      RETURNING "id"
    )
    SELECT id FROM created_user
  `);
  return result.rows.length > 0;
}

export async function revokeInvitation(actorId: string, id: string, reason: string) {
  const [invitation] = await getDb()
    .update(accountInvitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(accountInvitations.id, id),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt)
      )
    )
    .returning({ id: accountInvitations.id });
  if (!invitation) return false;

  await getDb().insert(auditEvents).values({
    actorId,
    action: "invitation.revoked",
    entityType: "account_invitation",
    entityId: invitation.id,
    reason,
  });
  return true;
}
