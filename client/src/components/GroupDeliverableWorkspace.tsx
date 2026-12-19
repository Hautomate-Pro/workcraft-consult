import { useEffect, useState, type FormEvent } from "react";
import { RubricReviewForm } from "./RubricReviewForm";
import {
  fetchDeliverableAssessment,
  type DeliverableAssessment,
  reviewGroupDeliverable,
  submitGroupDeliverable,
  type GroupDeliverable,
  type GroupDeliverableVersion,
  type ProjectMilestone,
} from "../lib/api";

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function VersionHistory({ versions }: { versions: GroupDeliverableVersion[] }) {
  if (versions.length === 0) return null;
  return (
    <ol className="mt-4 space-y-3 border-t border-line pt-4">
      {versions.map((version) => (
        <li key={version.id} className="rounded-lg border border-line bg-surface p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-fg">
              Version {version.version} · {version.submitterName}
            </h4>
            <time className="text-xs text-muted">{formatDate(version.createdAt)}</time>
          </div>
          <a
            href={version.url}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex text-sm font-semibold text-accent underline-offset-4 hover:underline"
          >
            Open submitted work
          </a>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
            {version.summary}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function GroupDeliverableWorkspace({
  projectGroupId,
  milestone,
  deliverable,
  versions,
  onSaved,
}: {
  projectGroupId: string;
  milestone: ProjectMilestone;
  deliverable?: GroupDeliverable;
  versions: GroupDeliverableVersion[];
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(deliverable?.title ?? "");
  const [summary, setSummary] = useState(deliverable?.summary ?? "");
  const [url, setUrl] = useState(deliverable?.url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const deadlinePassed = Boolean(milestone.dueAt && new Date(milestone.dueAt).getTime() <= Date.now());
  const accepted = deliverable?.status === "accepted";

  useEffect(() => {
    setTitle(deliverable?.title ?? "");
    setSummary(deliverable?.summary ?? "");
    setUrl(deliverable?.url ?? "");
  }, [deliverable]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await submitGroupDeliverable({
        projectGroupId,
        milestoneId: milestone.id,
        title,
        summary,
        url,
      });
      await onSaved();
      setMessage(deliverable ? "New version submitted to your instructor." : "Group deliverable submitted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit the group deliverable.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Group deliverable</p>
          <h3 className="mt-1 font-semibold text-fg">{milestone.title}</h3>
          {milestone.description && (
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{milestone.description}</p>
          )}
        </div>
        {deliverable && (
          <span className="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold capitalize text-accent">
            {deliverable.status.replace(/_/g, " ")}
          </span>
        )}
      </div>
      {milestone.dueAt && (
        <p className="mt-2 text-xs text-muted">Due {formatDate(milestone.dueAt)}</p>
      )}
      {deliverable?.reviewerFeedback && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-3">
          <h4 className="text-sm font-semibold text-fg">Instructor feedback</h4>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{deliverable.reviewerFeedback}</p>
        </div>
      )}
      {accepted ? (
        <p className="mt-4 text-sm text-muted">This group deliverable was accepted and is locked.</p>
      ) : deadlinePassed ? (
        <p className="mt-4 text-sm text-muted">The milestone deadline has passed; submissions are closed.</p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Deliverable title
            <input
              required
              minLength={2}
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Hosted work link
            <input
              required
              type="url"
              maxLength={2048}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Summary of the group’s work
            <textarea
              required
              maxLength={5000}
              rows={4}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            />
          </label>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          {message && <p role="status" className="text-sm text-accent">{message}</p>}
          <button
            type="submit"
            disabled={saving}
            className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
          >
            {saving ? "Submitting…" : deliverable ? "Submit new version" : "Submit group deliverable"}
          </button>
        </form>
      )}
      <VersionHistory versions={versions} />
    </article>
  );
}

export function GroupDeliverableReviewCard({
  deliverable,
  versions,
  onReviewed,
}: {
  deliverable: GroupDeliverable;
  versions: GroupDeliverableVersion[];
  onReviewed: () => Promise<void>;
}) {
  const [decision, setDecision] = useState<"" | "changes_requested" | "accepted">(
    deliverable.status === "submitted" ? "" : deliverable.status
  );
  const [feedback, setFeedback] = useState(deliverable.reviewerFeedback ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const locked = deliverable.status === "accepted";
  const [context, setContext] = useState<DeliverableAssessment | null>(null);

  useEffect(() => {
    let active = true;
    fetchDeliverableAssessment(deliverable.id)
      .then((result) => active && setContext(result))
      .catch(() => active && setContext(null));
    return () => {
      active = false;
    };
  }, [deliverable.id, deliverable.version, deliverable.status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await reviewGroupDeliverable(deliverable.id, {
        status: decision,
        feedback: feedback.trim() || undefined,
      });
      await onReviewed();
      setMessage(decision === "accepted" ? "Group deliverable accepted." : "Changes requested.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your review.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            {deliverable.projectGroupName} · {deliverable.milestoneTitle}
          </p>
          <h3 className="mt-1 font-semibold text-fg">{deliverable.title}</h3>
          <p className="mt-1 text-xs text-muted">
            Latest version {deliverable.version} by {deliverable.submitterName} · Submitted {formatDate(deliverable.submittedAt)}
          </p>
        </div>
        <span className="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold capitalize text-accent">
          {deliverable.status.replace(/_/g, " ")}
        </span>
      </div>
      <a
        href={deliverable.url}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex text-sm font-semibold text-accent underline-offset-4 hover:underline"
      >
        Open latest work
      </a>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{deliverable.summary}</p>
      <VersionHistory versions={versions} />
      {locked ? (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">This deliverable has been accepted.</p>
      ) : context?.rubric ? (
        <RubricReviewForm
          key={`${deliverable.id}-${deliverable.version}-${context.assessment?.id ?? "new"}`}
          deliverableId={deliverable.id}
          context={context}
          initialStatus={deliverable.status === "submitted" ? "" : deliverable.status}
          onSaved={onReviewed}
        />
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 grid gap-3 border-t border-line pt-4">
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Review decision
            <select
              required
              value={decision}
              onChange={(event) => setDecision(event.target.value as "" | "changes_requested" | "accepted")}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            >
              <option value="">Choose an outcome</option>
              <option value="changes_requested">Request changes</option>
              <option value="accepted">Accept</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Feedback {decision === "changes_requested" ? "(required)" : "(optional)"}
            <textarea
              required={decision === "changes_requested"}
              maxLength={5000}
              rows={4}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            />
          </label>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          {message && <p role="status" className="text-sm text-accent">{message}</p>}
          <button
            type="submit"
            disabled={saving || !decision}
            className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
          >
            {saving ? "Saving review…" : "Save review"}
          </button>
        </form>
      )}
    </article>
  );
}
