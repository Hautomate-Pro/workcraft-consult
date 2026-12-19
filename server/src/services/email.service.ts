import { createHash } from "node:crypto";
import { env } from "../config/env";

type InvitationEmailInput = {
  email: string;
  token: string;
  expiresAt: Date;
  cohortName: string;
  courseTitle: string;
  amountMinor: number;
  currency: "NGN" | "GBP";
  paymentProvider: "paystack" | "stripe";
};

type AccountStateEmailInput = {
  email: string;
  fullName: string;
  accountState: "active" | "suspended" | "rejected";
};

type EmailDeliveryResult = { status: "sent" | "not_configured" };
type AnnouncementEmailInput = {
  announcementId: string;
  title: string;
  body: string;
  recipients: Array<{ email: string; mentioned: boolean }>;
};
type ProjectGroupMessageEmailInput = {
  messageId: string;
  authorName: string;
  body: string;
  recipients: Array<{ email: string; mentioned: boolean }>;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

async function sendEmail(input: {
  email: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  if (!env.RESEND_FROM_EMAIL) {
    throw new Error("RESEND_FROM_EMAIL must be configured before sending email.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Workcraft Consult <${env.RESEND_FROM_EMAIL}>`,
      to: [input.email],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Resend rejected the email (HTTP ${response.status}).`);
  }
  return { status: "sent" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function sendAnnouncementBatch(
  messages: Array<{
    from: string;
    to: string[];
    subject: string;
    text: string;
    html: string;
  }>,
  idempotencyKey: string
): Promise<void> {
  const response = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Resend rejected an announcement email batch (HTTP ${response.status}).`);
  }
  const result: unknown = await response.json();
  if (
    !isRecord(result) ||
    !Array.isArray(result.data) ||
    result.data.length !== messages.length ||
    result.data.some((item) => !isRecord(item) || typeof item.id !== "string")
  ) {
    throw new Error("Resend returned an incomplete announcement email batch response.");
  }
}

export async function sendInvitationEmail(
  input: InvitationEmailInput
): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };

  const invitationUrl = new URL("/register", env.CLIENT_ORIGIN);
  invitationUrl.searchParams.set("invite", input.token);
  const link = invitationUrl.toString();
  const expiry = input.expiresAt.toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const amount = new Intl.NumberFormat(
    input.currency === "NGN" ? "en-NG" : "en-GB",
    { style: "currency", currency: input.currency }
  ).format(input.amountMinor / 100);
  const paymentGateway = input.paymentProvider === "paystack" ? "Paystack" : "Stripe";
  const safeLink = escapeHtml(link);
  const programme = `${input.courseTitle} · ${input.cohortName}`;
  const safeProgramme = escapeHtml(programme);
  const safeAmount = escapeHtml(amount);

  return sendEmail({
    email: input.email,
    subject: `Your Workcraft Consult registration for ${input.cohortName}`,
    text: [
      `You have been invited to register for ${programme}.`,
      `Tuition: ${amount}.`,
      `Payment is completed through secure ${paymentGateway} checkout.`,
      "",
      `Complete your registration and payment: ${link}`,
      `This link expires ${expiry} UTC and can only be used once.`,
      "After successful payment, an administrator must approve your account before you can sign in.",
      "",
      "If you were not expecting this invitation, you can ignore this email.",
    ].join("\n"),
    html: [
      `<p>You have been invited to register for ${safeProgramme}.</p>`,
      `<p>Tuition: <strong>${safeAmount}</strong>.</p>`,
      `<p>Payment is completed through secure ${paymentGateway} checkout.</p>`,
      `<p><a href="${safeLink}">Complete your registration and payment</a></p>`,
      `<p>This link expires ${escapeHtml(expiry)} UTC and can only be used once.</p>`,
      "<p>After successful payment, an administrator must approve your account before you can sign in.</p>",
      "<p>If you were not expecting this invitation, you can ignore this email.</p>",
    ].join(""),
  });
}

export async function sendAccountStateEmail(
  input: AccountStateEmailInput
): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };

  const accountUrl = new URL(
    input.accountState === "active" ? "/learner-portal" : "/contact",
    env.CLIENT_ORIGIN
  ).toString();
  const safeName = escapeHtml(input.fullName);
  const safeUrl = escapeHtml(accountUrl);

  const message =
    input.accountState === "active"
      ? {
          subject: "Your Workcraft Consult account is approved",
          text: `Hello ${input.fullName},\n\nYour account has been approved. You can now sign in to the learner portal:\n${accountUrl}`,
          html: `<p>Hello ${safeName},</p><p>Your account has been approved. You can now sign in to the <a href="${safeUrl}">learner portal</a>.</p>`,
        }
      : input.accountState === "suspended"
        ? {
            subject: "An update to your Workcraft Consult account",
            text: `Hello ${input.fullName},\n\nYour account access has been suspended. If you have questions, please contact Workcraft Consult:\n${accountUrl}`,
            html: `<p>Hello ${safeName},</p><p>Your account access has been suspended. If you have questions, please <a href="${safeUrl}">contact Workcraft Consult</a>.</p>`,
          }
        : {
            subject: "Update on your Workcraft Consult learner application",
            text: `Hello ${input.fullName},\n\nYour application for learner access was not approved at this time. If you have questions, please contact Workcraft Consult:\n${accountUrl}`,
            html: `<p>Hello ${safeName},</p><p>Your application for learner access was not approved at this time. If you have questions, please <a href="${safeUrl}">contact Workcraft Consult</a>.</p>`,
          };

  return sendEmail({
    email: input.email,
    ...message,
  });
}

export async function sendLearningAnnouncementEmails(
  input: AnnouncementEmailInput
): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  if (!env.RESEND_FROM_EMAIL) {
    throw new Error("RESEND_FROM_EMAIL must be configured before sending email.");
  }

  const portalUrl = new URL("/learner-portal", env.CLIENT_ORIGIN).toString();
  const safeTitle = escapeHtml(input.title);
  const safeBody = escapeHtml(input.body).replace(/\r?\n/g, "<br>");
  const safePortalUrl = escapeHtml(portalUrl);
  const subject = input.title.replace(/\s+/g, " ").trim().slice(0, 200);
  const messages = input.recipients.map((recipient) => {
    const intro = recipient.mentioned
      ? "You were personally mentioned in an announcement for your Workcraft Consult learning workspace."
      : "A new announcement has been posted to your Workcraft Consult learning workspace.";
    return {
      from: `Workcraft Consult <${env.RESEND_FROM_EMAIL}>`,
      to: [recipient.email],
      subject: `${recipient.mentioned ? "You were mentioned" : "New announcement"}: ${subject}`,
      text: [
        intro,
        "",
        input.title,
        "",
        input.body,
        "",
        `View your learning workspace: ${portalUrl}`,
      ].join("\n"),
      html: [
        `<p>${intro}</p>`,
        `<h2>${safeTitle}</h2>`,
        `<p>${safeBody}</p>`,
        `<p><a href="${safePortalUrl}">View your learning workspace</a></p>`,
      ].join(""),
    };
  });

  for (let offset = 0, batchIndex = 0; offset < messages.length; offset += 100, batchIndex += 1) {
    const batch = messages.slice(offset, offset + 100);
    const batchDigest = createHash("sha256")
      .update(JSON.stringify(batch))
      .digest("hex")
      .slice(0, 20);
    await sendAnnouncementBatch(
      batch,
      `announcement-${input.announcementId}-${batchIndex}-${batchDigest}`
    );
  }
  return { status: "sent" };
}

export async function sendProjectGroupMessageEmails(
  input: ProjectGroupMessageEmailInput
): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  if (!env.RESEND_FROM_EMAIL) {
    throw new Error("RESEND_FROM_EMAIL must be configured before sending email.");
  }

  const discussionUrl = new URL("/learner-portal", env.CLIENT_ORIGIN).toString();
  const safeAuthorName = escapeHtml(input.authorName);
  const safeBody = escapeHtml(input.body).replace(/\r?\n/g, "<br>");
  const safeDiscussionUrl = escapeHtml(discussionUrl);
  const messages = input.recipients.map((recipient) => {
    const intro = recipient.mentioned
      ? `${input.authorName} mentioned you in a project group discussion.`
      : "A new message was posted to your project group discussion.";
    return {
      from: `Workcraft Consult <${env.RESEND_FROM_EMAIL}>`,
      to: [recipient.email],
      subject: recipient.mentioned
        ? "You were mentioned in a project group"
        : "New project group message",
      text: [
        intro,
        "",
        `${input.authorName}:`,
        input.body,
        "",
        `Sign in to your learning workspace: ${discussionUrl}`,
      ].join("\n"),
      html: [
        `<p>${escapeHtml(intro)}</p>`,
        `<p><strong>${safeAuthorName}:</strong></p>`,
        `<p>${safeBody}</p>`,
        `<p><a href="${safeDiscussionUrl}">Sign in to your learning workspace</a></p>`,
      ].join(""),
    };
  });

  for (let offset = 0, batchIndex = 0; offset < messages.length; offset += 100, batchIndex += 1) {
    const batch = messages.slice(offset, offset + 100);
    const batchDigest = createHash("sha256")
      .update(JSON.stringify(batch))
      .digest("hex")
      .slice(0, 20);
    await sendAnnouncementBatch(
      batch,
      `project-group-message-${input.messageId}-${batchIndex}-${batchDigest}`
    );
  }
  return { status: "sent" };
}


export async function sendPasswordResetEmail(input: {
  email: string;
  fullName: string;
  token: string;
}): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };

  const resetUrl = new URL("/reset-password", env.CLIENT_ORIGIN);
  resetUrl.searchParams.set("token", input.token);
  const link = resetUrl.toString();
  const safeName = escapeHtml(input.fullName);
  const safeLink = escapeHtml(link);

  return sendEmail({
    email: input.email,
    subject: "Reset your Workcraft Consult password",
    text: [
      `Hello ${input.fullName},`,
      "",
      "Use this link to choose a new password. It can be used once and expires in 1 hour:",
      link,
      "",
      "If you did not ask for this, you can ignore this email and your password will stay the same.",
    ].join("\n"),
    html: [
      `<p>Hello ${safeName},</p>`,
      "<p>Use this link to choose a new password. It can be used once and expires in 1 hour:</p>",
      `<p><a href="${safeLink}">Reset your password</a></p>`,
      "<p>If you did not ask for this, you can ignore this email and your password will stay the same.</p>",
    ].join(""),
  });
}

export async function sendPasswordChangedEmail(input: {
  email: string;
  fullName: string;
}): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  const contactUrl = new URL("/contact", env.CLIENT_ORIGIN).toString();
  const safeName = escapeHtml(input.fullName);

  return sendEmail({
    email: input.email,
    subject: "Your Workcraft Consult password was changed",
    text: `Hello ${input.fullName},\n\nThe password for your account was just changed. If this was not you, please contact us straight away:\n${contactUrl}`,
    html: `<p>Hello ${safeName},</p><p>The password for your account was just changed. If this was not you, please <a href="${escapeHtml(contactUrl)}">contact us</a> straight away.</p>`,
  });
}

export async function sendDeadlineReminderEmail(input: {
  email: string;
  fullName: string;
  milestoneTitle: string;
  projectGroupName: string;
  dueAt: Date;
}): Promise<EmailDeliveryResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  const portalUrl = new URL("/dashboard", env.CLIENT_ORIGIN).toString();
  const due = input.dueAt.toUTCString();
  const subject = `Deadline coming up: ${input.milestoneTitle}`.slice(0, 200);
  return sendEmail({
    email: input.email,
    subject,
    text: [
      `Hello ${input.fullName},`,
      "",
      `The milestone "${input.milestoneTitle}" for ${input.projectGroupName} is due on ${due}.`,
      "",
      `Open your workspace: ${portalUrl}`,
    ].join("\n"),
    html: [
      `<p>Hello ${escapeHtml(input.fullName)},</p>`,
      `<p>The milestone <strong>${escapeHtml(input.milestoneTitle)}</strong> for ${escapeHtml(input.projectGroupName)} is due on ${escapeHtml(due)}.</p>`,
      `<p><a href="${escapeHtml(portalUrl)}">Open your workspace</a></p>`,
    ].join(""),
  });
}
