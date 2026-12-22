import { AuditLogPanel } from "../components/AuditLogPanel";
import { ManageCohortsPanel } from "../components/ManageCohortsPanel";
import { RubricsPanel } from "../components/RubricsPanel";
import { Copy, Download, Mail, Search } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { AdminInvitationsPanel } from "./AdminInvitationsPanel";
import {
  fetchUsers,
  fetchLearningSetup,
  fetchInterest,
  fetchMessages,
  createAccountInvitation,
  createClassGroup,
  createCohort,
  createCourse,
  createLearningAnnouncement,
  createMembership,
  createProjectGroup,
  revokeMembership,
  updateUserState,
  updateUserRole,
  updateMessageStatus,
  updateCohortStatus,
  updateCohortPricing,
  type AccountState,
  type AdminUserRow,
  type InterestRow,
  type LearningSetup,
  type MessageRow,
  type MessageStatus,
} from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type Tab = "signups" | "messages" | "users" | "invitations" | "learning" | "manage" | "rubrics" | "audit";
type NextCohortStatus = Exclude<LearningSetup["cohorts"][number]["status"], "draft">;

const nextCohortStatus: Partial<Record<LearningSetup["cohorts"][number]["status"], NextCohortStatus>> = {
  draft: "active",
  active: "completed",
  completed: "archived",
};

const statusOptions: { value: MessageStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "read", label: "Read" },
  { value: "replied", label: "Replied" },
];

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

function formatTuition(amountMinor: number, currency: "NGN" | "GBP") {
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-GB", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

export function AdminPage() {
  useDocumentTitle("Admin");
  const [tab, setTab] = useState<Tab>("signups");
  const [interest, setInterest] = useState<InterestRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [learningSetup, setLearningSetup] = useState<LearningSetup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "warning">("success");
  const [interestInviteLink, setInterestInviteLink] = useState("");
  const [invitingInterestEmail, setInvitingInterestEmail] = useState("");
  const [interestInviteCohortId, setInterestInviteCohortId] = useState("");
  const [query, setQuery] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [cohortCourseId, setCohortCourseId] = useState("");
  const [cohortName, setCohortName] = useState("");
  const [cohortStart, setCohortStart] = useState("");
  const [cohortEnd, setCohortEnd] = useState("");
  const [cohortPaymentProvider, setCohortPaymentProvider] = useState<"paystack" | "stripe">("paystack");
  const [cohortTuitionAmount, setCohortTuitionAmount] = useState("");
  const [editingPricing, setEditingPricing] = useState<{
    cohortId: string;
    paymentProvider: "paystack" | "stripe";
    tuitionAmount: string;
    reason: string;
  } | null>(null);
  const [groupCohortId, setGroupCohortId] = useState("");
  const [groupType, setGroupType] = useState<"class" | "project">("class");
  const [groupName, setGroupName] = useState("");
  const [groupBrief, setGroupBrief] = useState("");
  const [assignmentUserId, setAssignmentUserId] = useState("");
  const [assignmentCohortId, setAssignmentCohortId] = useState("");
  const [assignmentGroupType, setAssignmentGroupType] = useState<"class" | "project">("class");
  const [assignmentGroupId, setAssignmentGroupId] = useState("");
  const [assignmentReason, setAssignmentReason] = useState("");
  const [assignmentRole, setAssignmentRole] = useState<
    "learner" | "trainer" | "assessor" | "supervisor"
  >("learner");
  const [announcementCohortId, setAnnouncementCohortId] = useState("");
  const [announcementClassGroupId, setAnnouncementClassGroupId] = useState("");
  const [announcementMentionedUserIds, setAnnouncementMentionedUserIds] = useState<string[]>([]);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchInterest(),
      fetchMessages(),
      fetchUsers(),
      fetchLearningSetup(),
    ])
      .then(([interestRows, messageRows, userRows, setup]) => {
        if (!active) return;
        setInterest(interestRows);
        setMessages(messageRows);
        setUsers(userRows);
        setLearningSetup(setup);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load the data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return interest;
    return interest.filter((row) =>
      [row.fullName, row.email, row.phone, row.location, row.currentRole].some((value) =>
        value?.toLowerCase().includes(q)
      )
    );
  }, [interest, query]);

  const newCount = messages.filter((m) => m.status === "new").length;
  const activeUsers = users.filter((user) => user.accountState === "active");
  const payableCohorts = learningSetup?.cohorts.filter(
    (cohort) =>
      cohort.paymentProvider &&
      cohort.currency &&
      cohort.tuitionAmountMinor !== null &&
      cohort.tuitionAmountMinor > 0
  ) ?? [];
  const selectedAssignmentUser = activeUsers.find((user) => user.id === assignmentUserId);
  const assignmentGroups =
    assignmentGroupType === "class"
      ? learningSetup?.classGroups.filter((group) => group.cohortId === assignmentCohortId) ?? []
      : learningSetup?.projectGroups.filter((group) => group.cohortId === assignmentCohortId) ?? [];
  const announcementMentionCandidates = useMemo(() => {
    if (!learningSetup || !announcementCohortId) return [];
    const activeLearnerIds = new Set(
      users
        .filter((user) => user.role === "learner" && user.accountState === "active")
        .map((user) => user.id)
    );
    const now = Date.now();
    const candidates = new Map<string, { userId: string; fullName: string; email: string }>();
    for (const membership of learningSetup.memberships) {
      if (
        membership.cohortId !== announcementCohortId ||
        membership.membershipRole !== "learner" ||
        !activeLearnerIds.has(membership.userId) ||
        new Date(membership.startAt).getTime() > now ||
        (membership.endAt && new Date(membership.endAt).getTime() <= now) ||
        (announcementClassGroupId && membership.classGroupId !== announcementClassGroupId)
      ) {
        continue;
      }
      candidates.set(membership.userId, {
        userId: membership.userId,
        fullName: membership.fullName,
        email: membership.email,
      });
    }
    return [...candidates.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [announcementClassGroupId, announcementCohortId, learningSetup, users]);

  async function runLearningMutation(action: () => Promise<unknown>) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
      setLearningSetup(await fetchLearningSetup());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The change could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function submitCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runLearningMutation(async () => {
      await createCourse({ title: courseTitle, slug: courseSlug });
      setCourseTitle("");
      setCourseSlug("");
    });
  }

  function submitCohort(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runLearningMutation(async () => {
      await createCohort({
        courseId: cohortCourseId,
        name: cohortName,
        startDate: new Date(cohortStart).toISOString(),
        endDate: new Date(cohortEnd).toISOString(),
        timezone: "Africa/Lagos",
        paymentProvider: cohortPaymentProvider,
        tuitionAmount: Number(cohortTuitionAmount),
      });
      setCohortName("");
      setCohortStart("");
      setCohortEnd("");
      setCohortTuitionAmount("");
    });
  }

  function submitCohortPricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPricing) return;
    void runLearningMutation(async () => {
      await updateCohortPricing(editingPricing.cohortId, {
        paymentProvider: editingPricing.paymentProvider,
        tuitionAmount: Number(editingPricing.tuitionAmount),
        reason: editingPricing.reason,
      });
      setEditingPricing(null);
    });
  }

  function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runLearningMutation(async () => {
      if (groupType === "class") {
        await createClassGroup(groupCohortId, groupName);
      } else {
        await createProjectGroup(groupCohortId, groupName, groupBrief);
      }
      setGroupName("");
      setGroupBrief("");
    });
  }

  function submitAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runLearningMutation(async () => {
      await createMembership({
        userId: assignmentUserId,
        cohortId: assignmentCohortId,
        ...(assignmentGroupType === "class"
          ? { classGroupId: assignmentGroupId }
          : { projectGroupId: assignmentGroupId }),
        role: assignmentRole,
        reason: assignmentReason,
      });
      setAssignmentGroupId("");
      setAssignmentReason("");
    });
  }

  function submitAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    void createLearningAnnouncement({
      cohortId: announcementCohortId,
      ...(announcementClassGroupId ? { classGroupId: announcementClassGroupId } : {}),
      mentionedUserIds: announcementMentionedUserIds,
      title: announcementTitle,
      body: announcementBody,
    })
      .then((result) => {
        setAnnouncementTitle("");
        setAnnouncementBody("");
        setAnnouncementClassGroupId("");
        setAnnouncementMentionedUserIds([]);
        setNotice(result.notificationMessage);
        setNoticeTone(result.notificationStatus === "sent" ? "success" : "warning");
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Could not publish this announcement.");
      })
      .finally(() => setSaving(false));
  }

  async function removeAssignment(id: string) {
    const reason = window.prompt("Reason for revoking this assignment");
    if (!reason?.trim()) return;
    await runLearningMutation(() => revokeMembership(id, reason.trim()));
  }

  async function changeCohortStatus(cohort: LearningSetup["cohorts"][number]) {
    const status = nextCohortStatus[cohort.status];
    if (!status) return;
    const reason = window.prompt(
      `Reason for changing ${cohort.name} from ${cohort.status} to ${status}`
    );
    if (!reason?.trim()) return;
    await runLearningMutation(() =>
      updateCohortStatus(cohort.id, status, reason.trim())
    );
  }

  async function changeStatus(id: string, status: MessageStatus) {
    const previous = messages;
    setError("");
    setMessages((current) => current.map((m) => (m.id === id ? { ...m, status } : m)));
    try {
      await updateMessageStatus(id, status);
    } catch {
      setMessages(previous);
      setError("Could not update that message. Please try again.");
    }
  }

  async function changeUserState(id: string, accountState: AccountState) {
    const reason = window.prompt("Reason for this account decision");
    if (!reason?.trim()) return;
    const previous = users;
    setError("");
    setNotice("");
    setUsers((current) =>
      current.map((user) =>
        user.id === id ? { ...user, accountState, stateReason: reason.trim() } : user
      )
    );
    try {
      const result = await updateUserState(id, accountState, reason.trim());
      if (result.notificationStatus !== "not_applicable") {
        setNotice(result.notificationMessage);
        setNoticeTone(result.notificationStatus === "sent" ? "success" : "warning");
      }
    } catch (err) {
      setUsers(previous);
      setError(err instanceof Error ? err.message : "Could not update that account.");
    }
  }

  async function changeUserRole(id: string, role: AdminUserRow["role"]) {
    const reason = window.prompt("Reason for this role change");
    if (!reason?.trim()) return;
    const previous = users;
    setError("");
    setUsers((current) => current.map((user) => (user.id === id ? { ...user, role } : user)));
    try {
      await updateUserRole(id, role, reason.trim());
    } catch (err) {
      setUsers(previous);
      setError(err instanceof Error ? err.message : "Could not update that account role.");
    }
  }

  async function inviteInterestSignup(email: string) {
    const cohort = learningSetup?.cohorts.find(
      (item) => item.id === interestInviteCohortId
    );
    if (!cohort?.paymentProvider || !cohort.currency || !cohort.tuitionAmountMinor) {
      setError("Choose a cohort with tuition and a payment provider configured.");
      return;
    }
    if (!window.confirm(
      `Invite ${email} to ${cohort.name} for ${formatTuition(cohort.tuitionAmountMinor, cohort.currency)}?`
    )) return;
    setInvitingInterestEmail(email);
    setError("");
    setNotice("");
    setInterestInviteLink("");
    try {
      const result = await createAccountInvitation(email, cohort.id);
      setNotice(
        `${result.invitation.email}: ${result.deliveryMessage} The invitation expires ${formatDate(result.invitation.expiresAt)}.`
      );
      setNoticeTone(result.deliveryStatus === "sent" ? "success" : "warning");
      if (result.deliveryStatus !== "sent") {
        setInterestInviteLink(
          `${window.location.origin}/register?invite=${encodeURIComponent(result.token)}`
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the learner invitation.");
    } finally {
      setInvitingInterestEmail("");
    }
  }

  async function copyInterestInviteLink() {
    try {
      await navigator.clipboard.writeText(interestInviteLink);
      setNotice("Invitation link copied. Share it directly with the interested person.");
      setNoticeTone("success");
      setError("");
    } catch {
      setError("Could not copy the invitation link. Select and copy the link manually.");
    }
  }

  const tabClass = (active: boolean) =>
    `inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
      active ? "bg-brand text-brand-fg" : "border border-line bg-surface text-fg hover:bg-surface-2"
    }`;

  return (
    <>
      <PageHero eyebrow="Admin" title="Interest sign-ups and messages" description="People who registered interest in a programme, and messages sent through the contact form." />
      <section className="bg-bg py-10 sm:py-14">
        <Container>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" aria-pressed={tab === "signups"} onClick={() => setTab("signups")} className={tabClass(tab === "signups")}>
              Interest sign-ups ({interest.length})
            </button>
            <button type="button" aria-pressed={tab === "messages"} onClick={() => setTab("messages")} className={tabClass(tab === "messages")}>
              Messages ({messages.length})
              {newCount > 0 && (
                <span className="rounded-full bg-bad px-2 py-0.5 text-[10px] font-extrabold text-white">{newCount} new</span>
              )}
            </button>
            <button type="button" aria-pressed={tab === "users"} onClick={() => setTab("users")} className={tabClass(tab === "users")}>
              Accounts ({users.length})
            </button>
            <button type="button" aria-pressed={tab === "invitations"} onClick={() => setTab("invitations")} className={tabClass(tab === "invitations")}>
              Invitations
            </button>
            <button type="button" aria-pressed={tab === "learning"} onClick={() => setTab("learning")} className={tabClass(tab === "learning")}>
              Cohorts & groups
            </button>
            <button type="button" aria-pressed={tab === "manage"} onClick={() => setTab("manage")} className={tabClass(tab === "manage")}>
              Manage cohorts
            </button>
            <button type="button" aria-pressed={tab === "rubrics"} onClick={() => setTab("rubrics")} className={tabClass(tab === "rubrics")}>
              Rubrics
            </button>
            <button type="button" aria-pressed={tab === "audit"} onClick={() => setTab("audit")} className={tabClass(tab === "audit")}>
              Audit log
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
              {error}
            </p>
          )}
          {notice && (
            <p
              role={noticeTone === "warning" ? "alert" : "status"}
              className={`mt-5 rounded-lg border p-3 text-sm ${
                noticeTone === "success"
                  ? "border-ok/30 bg-surface-2 text-ok"
                  : "border-bad/30 bg-surface-2 text-bad"
              }`}
            >
              {notice}
            </p>
          )}
          {interestInviteLink && (
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                aria-label="Invitation link for interested person"
                readOnly
                value={interestInviteLink}
                className="min-w-64 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg"
              />
              <button
                type="button"
                onClick={() => void copyInterestInviteLink()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-bold text-fg hover:bg-surface"
              >
                <Copy size={15} aria-hidden="true" /> Copy invitation link
              </button>
            </div>
          )}

          {loading ? (
            <p role="status" className="py-16 text-center text-sm text-muted">Loading…</p>
          ) : tab === "signups" ? (
            <div className="mt-6">
              <p className="mb-4 text-sm text-muted">
                These are programme-interest submissions, not learner accounts. Choose a priced cohort before inviting someone. They complete registration and tuition payment from the invitation, then their learner account remains pending your approval.
              </p>
              <label className="mb-4 grid max-w-xl gap-1 text-sm font-semibold text-fg">
                Cohort for learner invitations
                <select
                  required
                  value={interestInviteCohortId}
                  onChange={(event) => {
                    setInterestInviteCohortId(event.target.value);
                    setInterestInviteLink("");
                    setNotice("");
                  }}
                  className="rounded-lg border border-line bg-surface px-3 py-2"
                >
                  <option value="">Select a cohort with tuition configured</option>
                  {payableCohorts.map((cohort) => {
                    if (cohort.tuitionAmountMinor === null || !cohort.currency) return null;
                    return (
                      <option key={cohort.id} value={cohort.id}>
                        {cohort.courseTitle} · {cohort.name} · {formatTuition(cohort.tuitionAmountMinor, cohort.currency)}
                      </option>
                    );
                  })}
                </select>
                {payableCohorts.length === 0 && (
                  <span className="font-normal text-muted">
                    Configure a cohort’s tuition and gateway in Cohorts &amp; groups first.
                  </span>
                )}
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="relative block w-full max-w-sm">
                  <span className="sr-only">Search interest sign-ups</span>
                  <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search name, email, location…"
                    className="w-full rounded-lg border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-fg placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  />
                </label>
                <a
                  href="/api/admin/interest.csv"
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-bold text-fg transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <Download size={16} aria-hidden="true" /> Download CSV
                </a>
              </div>

              {filtered.length === 0 ? (
                <p className="mt-8 rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
                  {interest.length === 0 ? "No sign-ups yet." : "No sign-ups match your search."}
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
                  <table className="w-full min-w-[920px] text-left text-sm">
                    <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Email</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Phone</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Location</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Current role</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Registered</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Learner account</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filtered.map((row) => (
                        <tr key={row.id} className="align-top">
                          <td className="px-4 py-3 font-semibold text-fg">
                            {row.fullName}
                            {row.note && <p className="mt-1 max-w-xs text-xs font-normal text-muted">{row.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-fg">
                            <a href={`mailto:${row.email}`} className="hover:text-accent hover:underline">{row.email}</a>
                          </td>
                          <td className="px-4 py-3 text-muted">{row.phone ?? "—"}</td>
                          <td className="px-4 py-3 text-muted">{row.location ?? "—"}</td>
                          <td className="px-4 py-3 text-muted">{row.currentRole ?? "—"}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(row.createdAt)}</td>
                          <td className="px-4 py-3">
                            {users.some((user) => user.email.toLowerCase() === row.email.toLowerCase()) ? (
                              <button
                                type="button"
                                onClick={() => setTab("users")}
                                className="text-sm font-bold text-accent hover:underline"
                              >
                                Manage account
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(invitingInterestEmail) || !interestInviteCohortId}
                                onClick={() => void inviteInterestSignup(row.email)}
                                className="text-sm font-bold text-accent hover:underline disabled:opacity-60"
                              >
                                {invitingInterestEmail === row.email ? "Sending invitation…" : "Invite to learner portal"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === "messages" ? (
            <div className="mt-6 space-y-4">
              {messages.length === 0 ? (
                <p className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">No messages yet.</p>
              ) : (
                messages.map((m) => (
                  <article key={m.id} className="rounded-xl border border-line bg-surface p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-bold text-fg">{m.subject || "(No subject)"}</h3>
                        <p className="mt-1 text-sm text-muted">
                          {m.name} ·{" "}
                          <a href={`mailto:${m.email}`} className="inline-flex items-center gap-1 text-accent hover:underline">
                            <Mail size={13} aria-hidden="true" />
                            {m.email}
                          </a>{" "}
                          · {formatDate(m.createdAt)}
                        </p>
                      </div>
                      <label className="text-xs font-semibold text-muted">
                        <span className="sr-only">Status for message from {m.name}</span>
                        <select
                          value={m.status}
                          onChange={(event) => changeStatus(m.id, event.target.value as MessageStatus)}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm font-semibold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                          {statusOptions.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-fg">{m.message}</p>
                  </article>
                ))
              )}
            </div>
          ) : tab === "users" ? (
            <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
              {users.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted">No accounts yet.</p>
              ) : (
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Email</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Role</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Account state</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {users.map((user) => (
                      <tr key={user.id} className="align-top">
                        <td className="px-4 py-3 font-semibold text-fg">{user.fullName}</td>
                        <td className="px-4 py-3 text-fg">{user.email}</td>
                        <td className="px-4 py-3">
                          <label>
                            <span className="sr-only">Change role for {user.fullName}</span>
                            <select
                              value={user.role}
                              onChange={(event) =>
                                changeUserRole(user.id, event.target.value as AdminUserRow["role"])
                              }
                              className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm font-semibold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <option value="learner">Learner</option>
                              <option value="instructor">Instructor</option>
                              <option value="admin">Admin</option>
                            </select>
                          </label>
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-surface-2 px-2 py-1 text-xs font-bold text-fg">
                            {user.accountState}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <label>
                            <span className="sr-only">Change account state for {user.fullName}</span>
                            <select
                              value={user.accountState}
                              onChange={(event) =>
                                changeUserState(user.id, event.target.value as AccountState)
                              }
                              className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm font-semibold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <option value="pending">Pending</option>
                              <option value="active">Active</option>
                              <option value="suspended">Suspended</option>
                              <option value="rejected">Rejected</option>
                            </select>
                          </label>
                          {user.stateReason && (
                            <p className="mt-1 max-w-xs text-xs text-muted">{user.stateReason}</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : tab === "manage" ? (
            <ManageCohortsPanel />
          ) : tab === "audit" ? (
            <AuditLogPanel />
          ) : tab === "rubrics" ? (
            <RubricsPanel />
          ) : tab === "invitations" ? (
            <AdminInvitationsPanel />
          ) : (
            <div className="mt-6 space-y-8">
                  <div className="grid gap-6 lg:grid-cols-2">
                    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                      <h2 className="font-display text-lg font-bold text-fg">Create course</h2>
                      <form onSubmit={submitCourse} className="mt-4 grid gap-3">
                        <label className="grid gap-1 text-sm font-semibold text-fg">
                          Course title
                          <input required value={courseTitle} onChange={(event) => {
                            const value = event.target.value;
                            setCourseTitle(value);
                            setCourseSlug(value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
                          }} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                        </label>
                        <label className="grid gap-1 text-sm font-semibold text-fg">
                          URL slug
                          <input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={courseSlug} onChange={(event) => setCourseSlug(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                        </label>
                        <button disabled={saving} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Create course</button>
                      </form>
                      {learningSetup?.courses.map((course) => (
                        <p key={course.id} className="mt-3 text-sm text-muted">{course.title} <span className="text-xs">({course.slug})</span></p>
                      ))}
                    </section>

                    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                      <h2 className="font-display text-lg font-bold text-fg">Create cohort</h2>
                      <form onSubmit={submitCohort} className="mt-4 grid gap-3">
                        <label className="grid gap-1 text-sm font-semibold text-fg">
                          Course
                          <select required value={cohortCourseId} onChange={(event) => setCohortCourseId(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                            <option value="">Select a course</option>
                            {learningSetup?.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold text-fg">
                          Cohort name
                          <input required value={cohortName} onChange={(event) => setCohortName(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm font-semibold text-fg">Starts
                            <input required type="datetime-local" value={cohortStart} onChange={(event) => setCohortStart(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                          </label>
                          <label className="grid gap-1 text-sm font-semibold text-fg">Ends
                            <input required type="datetime-local" value={cohortEnd} onChange={(event) => setCohortEnd(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                          </label>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                            Payment provider
                            <select
                              value={cohortPaymentProvider}
                              onChange={(event) => setCohortPaymentProvider(event.target.value as "paystack" | "stripe")}
                              className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                            >
                              <option value="paystack">Paystack · NGN</option>
                              <option value="stripe">Stripe · GBP</option>
                            </select>
                          </label>
                        </div>
                        <label className="grid gap-1 text-sm font-semibold text-fg">
                          Tuition amount ({cohortPaymentProvider === "paystack" ? "NGN" : "GBP"})
                          <input
                            required
                            type="number"
                            min="0.01"
                            max="100000000"
                            step="0.01"
                            value={cohortTuitionAmount}
                            onChange={(event) => setCohortTuitionAmount(event.target.value)}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                          />
                        </label>
                        <button disabled={saving || !learningSetup?.courses.length} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Create cohort</button>
                      </form>
                      {learningSetup?.cohorts.map((cohort) => (
                        <div key={cohort.id} className="mt-3 rounded-lg border border-line p-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-fg">{cohort.name} · {cohort.courseTitle}</p>
                              <p className="mt-1 text-xs capitalize text-muted">
                                {cohort.status} · {formatDate(cohort.startDate)} – {formatDate(cohort.endDate)} · {cohort.timezone}
                              </p>
                              <p className="mt-1 text-xs text-muted">
                                {cohort.paymentProvider && cohort.currency && cohort.tuitionAmountMinor
                                  ? `${cohort.paymentProvider === "paystack" ? "Paystack" : "Stripe"} · ${formatTuition(cohort.tuitionAmountMinor, cohort.currency)}`
                                  : "Tuition and payment provider not configured"}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setEditingPricing({
                                  cohortId: cohort.id,
                                  paymentProvider: cohort.paymentProvider ?? "paystack",
                                  tuitionAmount: cohort.tuitionAmountMinor
                                    ? String(cohort.tuitionAmountMinor / 100)
                                    : "",
                                  reason: "",
                                })}
                                className="min-h-9 rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg hover:bg-surface-2 disabled:opacity-60"
                              >
                                Set tuition
                              </button>
                              {nextCohortStatus[cohort.status] && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void changeCohortStatus(cohort)}
                                  className="min-h-9 rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg hover:bg-surface-2 disabled:opacity-60"
                                >
                                  {cohort.status === "draft"
                                    ? "Activate cohort"
                                    : cohort.status === "active"
                                      ? "Mark completed"
                                      : "Archive cohort"}
                                </button>
                              )}
                            </div>
                          </div>
                          {editingPricing?.cohortId === cohort.id && (
                            <form onSubmit={submitCohortPricing} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                              <label className="grid gap-1 text-sm font-semibold text-fg">
                                Payment provider
                                <select
                                  value={editingPricing.paymentProvider}
                                  onChange={(event) => setEditingPricing({
                                    ...editingPricing,
                                    paymentProvider: event.target.value as "paystack" | "stripe",
                                  })}
                                  className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                                >
                                  <option value="paystack">Paystack · NGN</option>
                                  <option value="stripe">Stripe · GBP</option>
                                </select>
                              </label>
                              <label className="grid gap-1 text-sm font-semibold text-fg">
                                Tuition ({editingPricing.paymentProvider === "paystack" ? "NGN" : "GBP"})
                                <input
                                  required
                                  type="number"
                                  min="0.01"
                                  max="100000000"
                                  step="0.01"
                                  value={editingPricing.tuitionAmount}
                                  onChange={(event) => setEditingPricing({
                                    ...editingPricing,
                                    tuitionAmount: event.target.value,
                                  })}
                                  className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                                />
                              </label>
                              <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                                Reason for price change
                                <input
                                  required
                                  minLength={3}
                                  maxLength={1000}
                                  value={editingPricing.reason}
                                  onChange={(event) => setEditingPricing({
                                    ...editingPricing,
                                    reason: event.target.value,
                                  })}
                                  className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                                />
                              </label>
                              <div className="flex gap-2 sm:col-span-2">
                                <button disabled={saving} className="min-h-9 rounded-lg bg-brand px-3 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Save tuition</button>
                                <button type="button" onClick={() => setEditingPricing(null)} className="min-h-9 rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg">Cancel</button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </section>

                    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                      <h2 className="font-display text-lg font-bold text-fg">Create class or project group</h2>
                      <form onSubmit={submitGroup} className="mt-4 grid gap-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm font-semibold text-fg">Group type
                            <select value={groupType} onChange={(event) => setGroupType(event.target.value as "class" | "project")} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                              <option value="class">Class group</option>
                              <option value="project">Project group</option>
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm font-semibold text-fg">Cohort
                            <select required value={groupCohortId} onChange={(event) => setGroupCohortId(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                              <option value="">Select a cohort</option>
                              {learningSetup?.cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
                            </select>
                          </label>
                        </div>
                        <label className="grid gap-1 text-sm font-semibold text-fg">Group name
                          <input required value={groupName} onChange={(event) => setGroupName(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                        </label>
                        {groupType === "project" && (
                          <label className="grid gap-1 text-sm font-semibold text-fg">Project brief (optional)
                            <textarea value={groupBrief} onChange={(event) => setGroupBrief(event.target.value)} rows={3} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                          </label>
                        )}
                        <button disabled={saving || !learningSetup?.cohorts.length} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Create group</button>
                      </form>
                      <p className="mt-3 text-sm text-muted">Class groups: {learningSetup?.classGroups.length ?? 0} · Project groups: {learningSetup?.projectGroups.length ?? 0}</p>
                    </section>

                    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                      <h2 className="font-display text-lg font-bold text-fg">Assign user to group</h2>
                      <form onSubmit={submitAssignment} className="mt-4 grid gap-3">
                        <label className="grid gap-1 text-sm font-semibold text-fg">Active account
                          <select required value={assignmentUserId} onChange={(event) => {
                            const id = event.target.value;
                            setAssignmentUserId(id);
                            const chosen = activeUsers.find((user) => user.id === id);
                            setAssignmentRole(
                              chosen?.role === "instructor"
                                ? assignmentGroupType === "project"
                                  ? "supervisor"
                                  : "trainer"
                                : "learner"
                            );
                          }} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                            <option value="">Select an active account</option>
                            {activeUsers.filter((user) => user.role !== "admin").map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.role}</option>)}
                          </select>
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm font-semibold text-fg">Cohort
                            <select required value={assignmentCohortId} onChange={(event) => {
                              setAssignmentCohortId(event.target.value);
                              setAssignmentGroupId("");
                            }} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                              <option value="">Select a cohort</option>
                              {learningSetup?.cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm font-semibold text-fg">Group type
                            <select value={assignmentGroupType} onChange={(event) => {
                              const type = event.target.value as "class" | "project";
                              setAssignmentGroupType(type);
                              setAssignmentGroupId("");
                              if (selectedAssignmentUser?.role === "instructor") {
                                setAssignmentRole(type === "project" ? "supervisor" : "trainer");
                              } else {
                                setAssignmentRole("learner");
                              }
                            }} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                              <option value="class">Class group</option>
                              <option value="project">Project group</option>
                            </select>
                          </label>
                        </div>
                        <label className="grid gap-1 text-sm font-semibold text-fg">Group
                          <select required value={assignmentGroupId} onChange={(event) => setAssignmentGroupId(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                            <option value="">Select a group</option>
                            {assignmentGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold text-fg">Assignment role
                          <select value={assignmentRole} onChange={(event) => setAssignmentRole(event.target.value as typeof assignmentRole)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                            {selectedAssignmentUser?.role === "learner" ? (
                              <option value="learner">Learner</option>
                            ) : assignmentGroupType === "class" ? (
                              <>
                                <option value="trainer">Trainer</option>
                                <option value="assessor">Assessor</option>
                              </>
                            ) : (
                              <>
                                <option value="supervisor">Supervisor</option>
                                <option value="assessor">Assessor</option>
                              </>
                            )}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold text-fg">Reason for assignment
                          <input required minLength={3} value={assignmentReason} onChange={(event) => setAssignmentReason(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                        </label>
                        <button disabled={saving || !activeUsers.length || !learningSetup?.cohorts.length} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Assign group</button>
                      </form>
                    </section>
                  </div>

                  <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                    <h2 className="font-display text-lg font-bold text-fg">Publish an announcement</h2>
                    <p className="mt-2 text-sm text-muted">
                      Leave the class group blank to publish to the entire cohort. Active learners in the audience are emailed.
                    </p>
                    <form onSubmit={submitAnnouncement} className="mt-4 grid gap-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-sm font-semibold text-fg">Cohort
                          <select
                            required
                            value={announcementCohortId}
                            onChange={(event) => {
                              setAnnouncementCohortId(event.target.value);
                              setAnnouncementClassGroupId("");
                              setAnnouncementMentionedUserIds([]);
                            }}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                          >
                            <option value="">Select a cohort</option>
                            {learningSetup?.cohorts.map((cohort) => (
                              <option key={cohort.id} value={cohort.id}>{cohort.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold text-fg">Class group (optional)
                          <select
                            value={announcementClassGroupId}
                            onChange={(event) => {
                              setAnnouncementClassGroupId(event.target.value);
                              setAnnouncementMentionedUserIds([]);
                            }}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                          >
                            <option value="">Entire cohort</option>
                            {learningSetup?.classGroups
                              .filter((group) => group.cohortId === announcementCohortId)
                              .map((group) => (
                                <option key={group.id} value={group.id}>{group.name}</option>
                              ))}
                          </select>
                        </label>
                      </div>
                      <fieldset className="grid gap-2">
                        <legend className="text-sm font-semibold text-fg">Personal mentions (optional)</legend>
                        <p className="text-xs text-muted">
                          Select up to 100 learners. They receive a personal email instead of the standard audience email.
                        </p>
                        {announcementMentionCandidates.length > 0 ? (
                          <div className="max-h-48 overflow-y-auto rounded-lg border border-line bg-surface-2 p-2">
                            {announcementMentionCandidates.map((candidate) => (
                              <label key={candidate.userId} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-fg hover:bg-surface">
                                <input
                                  type="checkbox"
                                  checked={announcementMentionedUserIds.includes(candidate.userId)}
                                  onChange={(event) =>
                                    setAnnouncementMentionedUserIds((current) =>
                                      event.target.checked
                                        ? [...current, candidate.userId]
                                        : current.filter((id) => id !== candidate.userId)
                                    )
                                  }
                                />
                                <span>{candidate.fullName} <span className="text-muted">· {candidate.email}</span></span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted">No active learners are available to mention in this audience.</p>
                        )}
                      </fieldset>
                      <label className="grid gap-1 text-sm font-semibold text-fg">Title
                        <input
                          required
                          minLength={2}
                          maxLength={200}
                          value={announcementTitle}
                          onChange={(event) => setAnnouncementTitle(event.target.value)}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-fg">Message
                        <textarea
                          required
                          maxLength={5000}
                          rows={4}
                          value={announcementBody}
                          onChange={(event) => setAnnouncementBody(event.target.value)}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                        />
                      </label>
                      <button
                        disabled={saving || !learningSetup?.cohorts.length}
                        className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
                      >
                        Publish announcement
                      </button>
                    </form>
                  </section>

                  <section className="overflow-x-auto rounded-xl border border-line bg-surface">
                    <h2 className="p-5 font-display text-lg font-bold text-fg">Current assignments</h2>
                    {(learningSetup?.memberships.filter((membership) => !membership.endAt).length ?? 0) === 0 ? (
                      <p className="px-5 pb-5 text-sm text-muted">No active group assignments yet.</p>
                    ) : (
                      <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="border-y border-line text-xs uppercase tracking-wider text-muted">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Account</th>
                            <th className="px-4 py-3 font-semibold">Cohort</th>
                            <th className="px-4 py-3 font-semibold">Group</th>
                            <th className="px-4 py-3 font-semibold">Assignment</th>
                            <th className="px-4 py-3 font-semibold">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {learningSetup?.memberships.filter((membership) => !membership.endAt).map((membership) => {
                            const groupName = membership.classGroupId
                              ? learningSetup.classGroups.find((group) => group.id === membership.classGroupId)?.name
                              : learningSetup.projectGroups.find((group) => group.id === membership.projectGroupId)?.name;
                            return (
                              <tr key={membership.id}>
                                <td className="px-4 py-3 text-fg">{membership.fullName}<p className="text-xs text-muted">{membership.email}</p></td>
                                <td className="px-4 py-3 text-muted">{membership.cohortName ?? "—"}</td>
                                <td className="px-4 py-3 text-muted">{groupName ?? "—"}</td>
                                <td className="px-4 py-3 capitalize text-muted">{membership.membershipRole}</td>
                                <td className="px-4 py-3"><button type="button" disabled={saving} onClick={() => void removeAssignment(membership.id)} className="text-sm font-bold text-bad hover:underline disabled:opacity-60">Revoke</button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      )}
                  </section>
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
