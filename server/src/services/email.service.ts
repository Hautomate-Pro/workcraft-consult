import { env } from "../config/env";

type InvitationEmailInput = {
  email: string;
  token: string;
  expiresAt: Date;
};

type InvitationEmailResult =
  | { status: "sent" }
  | { status: "not_configured" };

export async function sendInvitationEmail(
  input: InvitationEmailInput
): Promise<InvitationEmailResult> {
  if (!env.RESEND_API_KEY) return { status: "not_configured" };
  if (!env.RESEND_FROM_EMAIL) {
    throw new Error("RESEND_FROM_EMAIL must be configured before sending email.");
  }

  const invitationUrl = new URL("/register", env.CLIENT_ORIGIN);
  invitationUrl.searchParams.set("invite", input.token);
  const link = invitationUrl.toString();
  const expiry = input.expiresAt.toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Workcraft Consult <${env.RESEND_FROM_EMAIL}>`,
      to: [input.email],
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
        `<p><a href="${link}">Accept your invitation</a></p>`,
        `<p>This link expires ${expiry} UTC and can only be used once.</p>`,
        "<p>After applying, an administrator must approve your account before you can sign in.</p>",
        "<p>If you were not expecting this invitation, you can ignore this email.</p>",
      ].join(""),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Resend rejected the invitation email (HTTP ${response.status}).`);
  }
  return { status: "sent" };
}
