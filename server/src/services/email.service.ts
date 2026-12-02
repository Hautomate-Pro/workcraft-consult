import { env } from "../config/env";

type InvitationEmailInput = {
  email: string;
  token: string;
  expiresAt: Date;
};

type AccountStateEmailInput = {
  email: string;
  fullName: string;
  accountState: "active" | "suspended" | "rejected";
};

type EmailDeliveryResult = { status: "sent" | "not_configured" };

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
  const safeLink = escapeHtml(link);

  return sendEmail({
    email: input.email,
    subject: "Your Workcraft Consult learner invitation",
    text: [
      "You have been invited to create a Workcraft Consult learner account.",
      "",
      `Accept your invitation: ${link}`,
      `This link expires ${expiry} UTC and can only be used once.`,
      "After applying, an administrator must approve your account before you can sign in.",
      "",
      "If you were not expecting this invitation, you can ignore this email.",
    ].join("\n"),
    html: [
      "<p>You have been invited to create a Workcraft Consult learner account.</p>",
      `<p><a href="${safeLink}">Accept your invitation</a></p>`,
      `<p>This link expires ${escapeHtml(expiry)} UTC and can only be used once.</p>`,
      "<p>After applying, an administrator must approve your account before you can sign in.</p>",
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
