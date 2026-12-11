import { and, desc, eq, sql } from "drizzle-orm";
import {
  accountInvitations,
  auditEvents,
  cohorts,
  courses,
  getDb,
  registrationPayments,
  users,
} from "../db";

export async function getRegistrationPayment(id: string) {
  const [payment] = await getDb()
    .select()
    .from(registrationPayments)
    .where(eq(registrationPayments.id, id))
    .limit(1);
  return payment ?? null;
}

export async function getRegistrationPaymentByReference(providerReference: string) {
  const [payment] = await getDb()
    .select()
    .from(registrationPayments)
    .where(eq(registrationPayments.providerReference, providerReference))
    .limit(1);
  return payment ?? null;
}

export async function getPendingRegistrationPayment(invitationId: string) {
  const [payment] = await getDb()
    .select()
    .from(registrationPayments)
    .where(
      and(
        eq(registrationPayments.invitationId, invitationId),
        eq(registrationPayments.status, "pending")
      )
    )
    .orderBy(desc(registrationPayments.createdAt))
    .limit(1);
  return payment ?? null;
}

export async function createRegistrationPayment(input: {
  invitationId: string;
  provider: "paystack" | "stripe";
  amountMinor: number;
  currency: "NGN" | "GBP";
  fullName: string;
  passwordHash: string;
}) {
  const [created] = await getDb()
    .insert(registrationPayments)
    .values(input)
    .onConflictDoNothing({
      target: registrationPayments.invitationId,
      where: sql`${registrationPayments.status} = 'pending'`,
    })
    .returning();
  if (created) return created;
  return getPendingRegistrationPayment(input.invitationId);
}

export async function updatePendingRegistrationPayment(
  id: string,
  input: { fullName: string; passwordHash: string }
) {
  const [payment] = await getDb()
    .update(registrationPayments)
    .set(input)
    .where(
      and(
        eq(registrationPayments.id, id),
        eq(registrationPayments.status, "pending")
      )
    )
    .returning();
  return payment ?? null;
}

export async function saveRegistrationCheckout(
  id: string,
  input: { providerReference: string; checkoutUrl: string | null }
) {
  const [payment] = await getDb()
    .update(registrationPayments)
    .set(input)
    .where(
      and(
        eq(registrationPayments.id, id),
        eq(registrationPayments.status, "pending")
      )
    )
    .returning();
  return payment ?? null;
}

export async function markRegistrationPaymentFailed(id: string) {
  const [payment] = await getDb()
    .update(registrationPayments)
    .set({ status: "failed", passwordHash: null })
    .where(
      and(
        eq(registrationPayments.id, id),
        eq(registrationPayments.status, "pending")
      )
    )
    .returning({ id: registrationPayments.id });
  return Boolean(payment);
}

export async function completeRegistrationPayment(input: {
  id: string;
  providerReference: string;
  amountMinor: number;
  currency: "NGN" | "GBP";
}): Promise<"completed" | "already_completed" | "not_eligible"> {
  const result = await getDb().execute<{ id: string }>(sql`
    WITH eligible_payment AS (
      SELECT
        ${registrationPayments.id} AS payment_id,
        ${registrationPayments.invitationId} AS invitation_id,
        ${registrationPayments.fullName} AS full_name,
        ${registrationPayments.passwordHash} AS password_hash,
        ${accountInvitations.email} AS email
      FROM ${registrationPayments}
      INNER JOIN ${accountInvitations}
        ON ${registrationPayments.invitationId} = ${accountInvitations.id}
      WHERE ${registrationPayments.id} = ${input.id}
        AND ${registrationPayments.status} = 'pending'
        AND ${registrationPayments.providerReference} = ${input.providerReference}
        AND ${registrationPayments.amountMinor} = ${input.amountMinor}
        AND ${registrationPayments.currency} = ${input.currency}
        AND ${registrationPayments.passwordHash} IS NOT NULL
        AND ${accountInvitations.acceptedAt} IS NULL
        AND ${accountInvitations.revokedAt} IS NULL
      FOR UPDATE
    ),
    created_user AS (
      INSERT INTO ${users} ("full_name", "email", "password_hash", "account_state")
      SELECT full_name, email, password_hash, 'pending'
      FROM eligible_payment
      ON CONFLICT ("email") DO NOTHING
      RETURNING "id" AS id
    ),
    consumed_invitation AS (
      UPDATE ${accountInvitations}
      SET "accepted_at" = NOW()
      WHERE ${accountInvitations.id} = (SELECT invitation_id FROM eligible_payment)
        AND EXISTS (SELECT 1 FROM created_user)
      RETURNING "id"
    ),
    completed_payment AS (
      UPDATE ${registrationPayments}
      SET
        "status" = 'paid',
        "user_id" = (SELECT id FROM created_user),
        "paid_at" = NOW(),
        "password_hash" = NULL
      WHERE ${registrationPayments.id} = (SELECT payment_id FROM eligible_payment)
        AND EXISTS (SELECT 1 FROM created_user)
        AND EXISTS (SELECT 1 FROM consumed_invitation)
      RETURNING "id"
    )
    SELECT id FROM completed_payment
  `);
  if (result.rows.length > 0) {
    const [payment] = await getDb()
      .select({
        invitationId: registrationPayments.invitationId,
        userId: registrationPayments.userId,
      })
      .from(registrationPayments)
      .where(eq(registrationPayments.id, input.id))
      .limit(1);
    if (payment?.userId) {
      await getDb().insert(auditEvents).values({
        actorId: payment.userId,
        action: "registration.payment_completed",
        entityType: "registration_payment",
        entityId: input.id,
        metadata: { invitationId: payment.invitationId },
      });
    }
    return "completed";
  }

  const payment = await getRegistrationPayment(input.id);
  return payment?.status === "paid" ? "already_completed" : "not_eligible";
}

export async function listRegistrationPayments() {
  return getDb()
    .select({
      id: registrationPayments.id,
      email: accountInvitations.email,
      fullName: registrationPayments.fullName,
      cohortName: cohorts.name,
      courseTitle: courses.title,
      provider: registrationPayments.provider,
      currency: registrationPayments.currency,
      amountMinor: registrationPayments.amountMinor,
      status: registrationPayments.status,
      createdAt: registrationPayments.createdAt,
      paidAt: registrationPayments.paidAt,
    })
    .from(registrationPayments)
    .innerJoin(
      accountInvitations,
      eq(registrationPayments.invitationId, accountInvitations.id)
    )
    .leftJoin(cohorts, eq(accountInvitations.cohortId, cohorts.id))
    .leftJoin(courses, eq(cohorts.courseId, courses.id))
    .orderBy(desc(registrationPayments.createdAt))
    .limit(1000);
}
