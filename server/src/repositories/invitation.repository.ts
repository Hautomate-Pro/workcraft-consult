import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import {
  accountInvitations,
  auditEvents,
  cohorts,
  courses,
  getDb,
  registrationPayments,
  users,
} from "../db";

const INVITATION_LIFETIME_DAYS = 7;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInvitation(actorId: string, email: string, cohortId: string) {
  const [existingUser] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existingUser) return { error: "account_exists" as const };

  const [cohort] = await getDb()
    .select({
      id: cohorts.id,
      name: cohorts.name,
      courseTitle: courses.title,
      paymentProvider: cohorts.paymentProvider,
      currency: cohorts.currency,
      amountMinor: cohorts.tuitionAmountMinor,
    })
    .from(cohorts)
    .innerJoin(courses, eq(cohorts.courseId, courses.id))
    .where(eq(cohorts.id, cohortId))
    .limit(1);
  if (
    !cohort ||
    !cohort.paymentProvider ||
    !cohort.currency ||
    !cohort.amountMinor ||
    cohort.amountMinor < 1
  ) {
    return { error: "cohort_payment_not_configured" as const };
  }

  const [paymentInProgress] = await getDb()
    .select({ id: registrationPayments.id })
    .from(registrationPayments)
    .innerJoin(
      accountInvitations,
      eq(registrationPayments.invitationId, accountInvitations.id)
    )
    .where(
      and(
        eq(accountInvitations.email, email),
        eq(registrationPayments.status, "pending")
      )
    )
    .limit(1);
  if (paymentInProgress) return { error: "payment_in_progress" as const };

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
  const [createdInvitation] = await getDb()
    .insert(accountInvitations)
    .values({
      email,
      tokenHash: hashToken(token),
      invitedBy: actorId,
      expiresAt,
      cohortId: cohort.id,
      paymentProvider: cohort.paymentProvider,
      currency: cohort.currency,
      amountMinor: cohort.amountMinor,
    })
    .onConflictDoNothing()
    .returning({
      id: accountInvitations.id,
      email: accountInvitations.email,
      expiresAt: accountInvitations.expiresAt,
      cohortId: accountInvitations.cohortId,
      paymentProvider: accountInvitations.paymentProvider,
      currency: accountInvitations.currency,
      amountMinor: accountInvitations.amountMinor,
    });

  if (!createdInvitation) return { error: "active_invitation_exists" as const };
  const invitation = {
    ...createdInvitation,
    cohortName: cohort.name,
    courseTitle: cohort.courseTitle,
    paymentProvider: cohort.paymentProvider,
    currency: cohort.currency,
    amountMinor: cohort.amountMinor,
  };

  await getDb().insert(auditEvents).values({
    actorId,
    action: "invitation.created",
    entityType: "account_invitation",
    entityId: invitation.id,
    metadata: {
      email: invitation.email,
      cohortId: invitation.cohortId,
      paymentProvider: invitation.paymentProvider,
      currency: invitation.currency,
      amountMinor: invitation.amountMinor,
      expiresAt: invitation.expiresAt.toISOString(),
    },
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
      cohortId: accountInvitations.cohortId,
      cohortName: cohorts.name,
      paymentProvider: accountInvitations.paymentProvider,
      currency: accountInvitations.currency,
      amountMinor: accountInvitations.amountMinor,
      pendingPayment: sql<boolean>`EXISTS (
        SELECT 1
        FROM ${registrationPayments}
        WHERE ${registrationPayments.invitationId} = ${accountInvitations.id}
          AND ${registrationPayments.status} = 'pending'
      )`,
    })
    .from(accountInvitations)
    .leftJoin(cohorts, eq(accountInvitations.cohortId, cohorts.id))
    .orderBy(desc(accountInvitations.createdAt))
    .limit(1000);
}

export async function findInvitation(token: string) {
  const [invitation] = await getDb()
    .select({
      id: accountInvitations.id,
      email: accountInvitations.email,
      expiresAt: accountInvitations.expiresAt,
      cohortId: accountInvitations.cohortId,
      cohortName: cohorts.name,
      courseTitle: courses.title,
      paymentProvider: accountInvitations.paymentProvider,
      currency: accountInvitations.currency,
      amountMinor: accountInvitations.amountMinor,
    })
    .from(accountInvitations)
    .innerJoin(cohorts, eq(accountInvitations.cohortId, cohorts.id))
    .innerJoin(courses, eq(cohorts.courseId, courses.id))
    .where(
      and(
        eq(accountInvitations.tokenHash, hashToken(token)),
        isNotNull(accountInvitations.cohortId),
        isNotNull(accountInvitations.paymentProvider),
        isNotNull(accountInvitations.currency),
        isNotNull(accountInvitations.amountMinor),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt),
        gt(accountInvitations.expiresAt, new Date())
      )
    )
    .limit(1);
  return invitation ?? null;
}

export async function revokeInvitation(actorId: string, id: string, reason: string) {
  const [paymentInProgress] = await getDb()
    .select({ id: registrationPayments.id })
    .from(registrationPayments)
    .where(
      and(
        eq(registrationPayments.invitationId, id),
        eq(registrationPayments.status, "pending")
      )
    )
    .limit(1);
  if (paymentInProgress) return "payment_in_progress" as const;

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
  if (!invitation) return "not_found" as const;

  await getDb().insert(auditEvents).values({
    actorId,
    action: "invitation.revoked",
    entityType: "account_invitation",
    entityId: invitation.id,
    reason,
  });
  return "revoked" as const;
}

/** Which of these emails already have an invitation that is still usable. */
export async function findActiveInvitationEmails(emails: string[]): Promise<Map<string, Date>> {
  if (emails.length === 0) return new Map();
  const rows = await getDb()
    .select({ email: accountInvitations.email, expiresAt: accountInvitations.expiresAt })
    .from(accountInvitations)
    .where(
      and(
        inArray(accountInvitations.email, emails),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt),
        gt(accountInvitations.expiresAt, new Date())
      )
    );
  return new Map(rows.map((row) => [row.email, row.expiresAt]));
}
