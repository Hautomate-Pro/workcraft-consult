import { useEffect, useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { BulkInvitePanel } from "../components/BulkInvitePanel";
import {
  createAccountInvitation,
  fetchAccountInvitations,
  fetchLearningSetup,
  fetchRegistrationPayments,
  revokeAccountInvitation,
  type AccountInvitationRow,
  type LearningSetup,
  type RegistrationPaymentRow,
} from "../lib/api";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminInvitationsPanel() {
  const [invitations, setInvitations] = useState<AccountInvitationRow[]>([]);
  const [payments, setPayments] = useState<RegistrationPaymentRow[]>([]);
  const [learningSetup, setLearningSetup] = useState<LearningSetup | null>(null);
  const [email, setEmail] = useState("");
  const [cohortId, setCohortId] = useState("");
  const [createdLink, setCreatedLink] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "warning" | "error">("success");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const configuredCohorts = learningSetup?.cohorts.filter(
    (cohort) =>
      cohort.paymentProvider &&
      cohort.currency &&
      cohort.tuitionAmountMinor !== null &&
      cohort.tuitionAmountMinor > 0
  ) ?? [];

  async function refreshInvitations() {
    setInvitations(await fetchAccountInvitations());
  }

  async function refreshPayments() {
    setPayments(await fetchRegistrationPayments());
  }

  useEffect(() => {
    let active = true;
    fetchAccountInvitations()
      .then((items) => {
        if (active) setInvitations(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load invitations.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    fetchLearningSetup()
      .then((setup) => {
        if (active) setLearningSetup(setup);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load cohorts.");
      });
    fetchRegistrationPayments()
      .then((items) => {
        if (active) setPayments(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load payment records.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    setCreatedLink("");
    try {
      const result = await createAccountInvitation(email.trim(), cohortId);
      setCreatedLink(`${window.location.origin}/register?invite=${encodeURIComponent(result.token)}`);
      setEmail("");
      setCohortId("");
      setNotice(
        `${result.invitation.email}: ${result.deliveryMessage} The invitation expires ${formatDate(result.invitation.expiresAt)}.`
      );
      setNoticeTone(
        result.deliveryStatus === "sent"
          ? "success"
          : result.deliveryStatus === "failed"
            ? "error"
            : "warning"
      );
      await refreshInvitations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The invitation could not be created.");
    } finally {
      setSaving(false);
    }
  }

  async function copyInvitationLink() {
    try {
      await navigator.clipboard.writeText(createdLink);
      setNotice("Invitation link copied. Share it directly with the invited learner.");
      setNoticeTone("success");
      setError("");
    } catch {
      setError("Could not copy the invitation link. Select and copy the link manually.");
    }
  }

  async function cancelInvitation(id: string) {
    const reason = window.prompt("Reason for revoking this invitation");
    if (!reason?.trim()) return;
    setSaving(true);
    setError("");
    try {
      await revokeAccountInvitation(id, reason.trim());
      await refreshInvitations();
      setNotice("Invitation revoked.");
      setNoticeTone("success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The invitation could not be revoked.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 space-y-6">
      {error && (
        <p role="alert" className="rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
          {error}
        </p>
      )}
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-fg">Issue learner invitation</h2>
        <p className="mt-2 text-sm text-muted">
          Invitations are bound to the invitee’s email, work once, and expire after 7 days. If email delivery is unavailable, you can copy and share the link securely.
        </p>
        <form onSubmit={submitInvitation} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid min-w-64 flex-1 gap-1 text-sm font-semibold text-fg">
            Priced cohort
            <select
              required
              value={cohortId}
              onChange={(event) => setCohortId(event.target.value)}
              className="rounded-lg border border-line bg-surface-2 px-3 py-2"
            >
              <option value="">Select a cohort</option>
              {configuredCohorts.map((cohort) => {
                if (cohort.currency === null || cohort.tuitionAmountMinor === null) return null;
                return (
                  <option key={cohort.id} value={cohort.id}>
                    {cohort.courseTitle} · {cohort.name} ·{" "}
                    {new Intl.NumberFormat(cohort.currency === "NGN" ? "en-NG" : "en-GB", {
                      style: "currency",
                      currency: cohort.currency,
                    }).format(cohort.tuitionAmountMinor / 100)}
                  </option>
                );
              })}
            </select>
            {configuredCohorts.length === 0 && (
              <span className="font-normal text-muted">Configure cohort tuition and gateway first.</span>
            )}
          </label>
          <label className="grid min-w-64 flex-1 gap-1 text-sm font-semibold text-fg">
            Invitee email
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setCreatedLink("");
                setNotice("");
              }}
              className="rounded-lg border border-line bg-surface-2 px-3 py-2"
            />
          </label>
          <button disabled={saving || !cohortId} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">
            Create invitation
          </button>
        </form>
        {createdLink && (
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              aria-label="New invitation link"
              readOnly
              value={createdLink}
              className="min-w-64 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg"
            />
            <button
              type="button"
              onClick={() => void copyInvitationLink()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-bold text-fg hover:bg-surface"
            >
              <Copy size={15} aria-hidden="true" /> Copy link
            </button>
          </div>
        )}
        {notice && (
          <p
            role={noticeTone === "error" ? "alert" : "status"}
            className={`mt-3 text-sm ${noticeTone === "success" ? "text-ok" : noticeTone === "error" ? "text-bad" : "text-muted"}`}
          >
            {notice}
          </p>
        )}
      </section>

      <BulkInvitePanel cohorts={configuredCohorts} onDone={refreshInvitations} />

      <section className="overflow-x-auto rounded-xl border border-line bg-surface">
        {loading ? (
          <p role="status" className="p-8 text-center text-sm text-muted">Loading invitations…</p>
        ) : invitations.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">No invitations yet.</p>
        ) : (
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Invitee</th>
                <th scope="col" className="px-4 py-3 font-semibold">Cohort / tuition</th>
                <th scope="col" className="px-4 py-3 font-semibold">Created</th>
                <th scope="col" className="px-4 py-3 font-semibold">Expires</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                <th scope="col" className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {invitations.map((invitation) => {
                const expired = new Date(invitation.expiresAt).getTime() <= Date.now();
                const state = invitation.acceptedAt
                  ? "Accepted"
                  : invitation.revokedAt
                    ? "Revoked"
                    : expired
                      ? "Expired"
                      : invitation.pendingPayment
                        ? "Payment started"
                        : "Pending";
                const canRevoke =
                  !invitation.acceptedAt &&
                  !invitation.revokedAt &&
                  !expired &&
                  !invitation.pendingPayment;
                const tuition =
                  invitation.amountMinor !== null && invitation.currency
                    ? new Intl.NumberFormat(invitation.currency === "NGN" ? "en-NG" : "en-GB", {
                        style: "currency",
                        currency: invitation.currency,
                      }).format(invitation.amountMinor / 100)
                    : "—";
                return (
                  <tr key={invitation.id}>
                    <td className="px-4 py-3 text-fg">{invitation.email}</td>
                    <td className="px-4 py-3 text-muted">
                      {invitation.cohortName ?? "—"} · {tuition}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(invitation.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(invitation.expiresAt)}</td>
                    <td className="px-4 py-3 text-muted">{state}</td>
                    <td className="px-4 py-3">
                      {canRevoke ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void cancelInvitation(invitation.id)}
                          className="text-sm font-bold text-bad hover:underline disabled:opacity-60"
                        >
                          Revoke
                        </button>
                      ) : invitation.pendingPayment ? "Payment in progress" : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="overflow-x-auto rounded-xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line p-4">
          <div>
            <h2 className="font-display font-bold text-fg">Registration payments</h2>
            <p className="mt-1 text-xs text-muted">Paid registrations create learner accounts pending your approval.</p>
          </div>
          <button
            type="button"
            onClick={() => void refreshPayments().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not refresh payments."))}
            className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-fg"
          >
            Refresh
          </button>
        </div>
        {payments.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">No registration payments yet.</p>
        ) : (
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Learner</th>
                <th scope="col" className="px-4 py-3 font-semibold">Cohort</th>
                <th scope="col" className="px-4 py-3 font-semibold">Amount</th>
                <th scope="col" className="px-4 py-3 font-semibold">Gateway</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                <th scope="col" className="px-4 py-3 font-semibold">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="px-4 py-3 text-fg">
                    {payment.fullName}<span className="block text-xs text-muted">{payment.email}</span>
                  </td>
                  <td className="px-4 py-3 text-muted">{payment.courseTitle ?? "—"} · {payment.cohortName ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-fg">
                    {new Intl.NumberFormat(payment.currency === "NGN" ? "en-NG" : "en-GB", {
                      style: "currency",
                      currency: payment.currency,
                    }).format(payment.amountMinor / 100)}
                  </td>
                  <td className="px-4 py-3 text-muted">{payment.provider === "paystack" ? "Paystack" : "Stripe"}</td>
                  <td className="px-4 py-3 text-muted">{payment.status}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(payment.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
