import { useEffect, useState, type FormEvent } from "react";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { ProjectGroupDiscussion } from "../components/ProjectGroupDiscussion";
import { GroupDeliverableReviewCard } from "../components/GroupDeliverableWorkspace";
import {
  fetchLearningWorkspace,
  createProjectMilestone,
  fetchRubrics,
  reviewProjectWork,
  type Rubric,
  type LearningWorkspace,
  type ProjectSubmission,
} from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function InstructorProjectsPage() {
  useDocumentTitle("Project review");
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDescription, setMilestoneDescription] = useState("");
  const [milestoneDueAt, setMilestoneDueAt] = useState("");
  const [milestoneProjectGroupId, setMilestoneProjectGroupId] = useState("");
  const [milestoneSaving, setMilestoneSaving] = useState(false);
  const [milestoneRubricId, setMilestoneRubricId] = useState("");
  const [groupRubrics, setGroupRubrics] = useState<Rubric[]>([]);

  useEffect(() => {
    setMilestoneRubricId("");
    if (!milestoneProjectGroupId) {
      setGroupRubrics([]);
      return;
    }
    fetchRubrics({ projectGroupId: milestoneProjectGroupId })
      .then(setGroupRubrics)
      .catch(() => setGroupRubrics([]));
  }, [milestoneProjectGroupId]);

  async function reloadWorkspace() {
    setWorkspace(await fetchLearningWorkspace());
  }

  async function submitMilestone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!milestoneProjectGroupId) {
      setError("Select a project group for the milestone.");
      return;
    }
    setMilestoneSaving(true);
    setError("");
    try {
      await createProjectMilestone({
        projectGroupId: milestoneProjectGroupId,
        title: milestoneTitle,
        description: milestoneDescription || undefined,
        dueAt: milestoneDueAt ? new Date(milestoneDueAt).toISOString() : undefined,
        rubricId: milestoneRubricId || undefined,
      });
      await reloadWorkspace();
      setMilestoneTitle("");
      setMilestoneDescription("");
      setMilestoneDueAt("");
      setMilestoneProjectGroupId("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the milestone.");
    } finally {
      setMilestoneSaving(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchLearningWorkspace()
      .then((data) => {
        if (active) setWorkspace(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load project submissions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <PageHero
        eyebrow="Instructor workspace"
        title="Project submissions"
        description="Review work from learners in project groups assigned to you."
      />
      <section className="bg-bg py-10 sm:py-14">
        <Container className="max-w-5xl">
          {error && (
            <p role="alert" className="mb-5 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">
              {error}
            </p>
          )}
          {loading ? (
            <p role="status" className="py-16 text-center text-sm text-muted">Loading project submissions…</p>
          ) : workspace?.projectGroups.length ? (
            <div className="space-y-6">
              <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
                <h2 className="font-display text-lg font-bold text-fg">Create project milestone</h2>
                <form onSubmit={submitMilestone} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                    Project group
                    <select
                      required
                      value={milestoneProjectGroupId}
                      onChange={(event) => setMilestoneProjectGroupId(event.target.value)}
                      className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                    >
                      <option value="">Select a project group</option>
                      {workspace.projectGroups.map((projectGroup) => (
                        <option key={projectGroup.id} value={projectGroup.id}>
                          {projectGroup.cohortName} · {projectGroup.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-fg">
                    Milestone title
                    <input required minLength={2} maxLength={200} value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-fg">
                    Due date (optional)
                    <input type="datetime-local" value={milestoneDueAt} onChange={(event) => setMilestoneDueAt(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                  </label>
                  {groupRubrics.length > 0 && (
                    <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                      Scoring rubric (optional)
                      <select
                        value={milestoneRubricId}
                        onChange={(event) => setMilestoneRubricId(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      >
                        <option value="">No rubric (accept or request changes only)</option>
                        {groupRubrics.map((rubric) => (
                          <option key={rubric.id} value={rubric.id}>
                            {rubric.name} · {rubric.criteria.reduce((sum, c) => sum + c.maxPoints, 0)} points
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                    Description (optional)
                    <textarea maxLength={2000} rows={3} value={milestoneDescription} onChange={(event) => setMilestoneDescription(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                  </label>
                  <button disabled={milestoneSaving} className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">
                    {milestoneSaving ? "Creating…" : "Create milestone"}
                  </button>
                </form>
              </section>
              {workspace.projectGroups.map((projectGroup) => {
                const submissions = workspace.projectSubmissions.filter(
                  (submission) => submission.projectGroupId === projectGroup.id
                );
                const deliverables = workspace.groupDeliverables.filter(
                  (deliverable) => deliverable.projectGroupId === projectGroup.id
                );
                return (
                  <section key={projectGroup.id} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
                    <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                      {projectGroup.cohortName}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-bold text-fg">{projectGroup.name}</h2>
                    {projectGroup.brief && (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
                        {projectGroup.brief}
                      </p>
                    )}
                    <div className="mt-5">
                      <ProjectGroupDiscussion projectGroupId={projectGroup.id} />
                    </div>
                    <div className="mt-5">
                      <h3 className="font-semibold text-fg">Group milestone deliverables</h3>
                      {deliverables.length ? (
                        <div className="mt-3 space-y-4">
                          {deliverables.map((deliverable) => (
                            <GroupDeliverableReviewCard
                              key={deliverable.id}
                              deliverable={deliverable}
                              versions={workspace.groupDeliverableVersions.filter(
                                (version) => version.deliverableId === deliverable.id
                              )}
                              onReviewed={reloadWorkspace}
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-muted">No group deliverables have been submitted yet.</p>
                      )}
                    </div>
                    <h3 className="mt-5 font-semibold text-fg">Individual project records</h3>
                    {submissions.length ? (
                      <div className="mt-5 space-y-4">
                        {submissions.map((submission) => (
                          <ProjectReviewCard
                            key={submission.id}
                            submission={submission}
                            onReviewed={reloadWorkspace}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-muted">No learner submissions yet.</p>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
              No project groups are assigned to your instructor account yet.
            </p>
          )}
        </Container>
      </section>
    </>
  );
}

function ProjectReviewCard({
  submission,
  onReviewed,
}: {
  submission: ProjectSubmission;
  onReviewed: () => Promise<void>;
}) {
  const [decision, setDecision] = useState<"" | "revision_requested" | "approved">(
    submission.status === "submitted" ? "" : submission.status
  );
  const [feedback, setFeedback] = useState(submission.reviewerFeedback ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await reviewProjectWork(submission.id, {
        status: decision,
        feedback: feedback.trim() || undefined,
      });
      await onReviewed();
      setMessage(decision === "approved" ? "Submission approved." : "Revision requested.");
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
          <h3 className="font-semibold text-fg">{submission.learnerName} · {submission.title}</h3>
          <p className="mt-1 text-xs text-muted">
            Submitted {formatDate(submission.submittedAt)} · Status: {submission.status.replace(/_/g, " ")}
          </p>
        </div>
        <a
          href={submission.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center rounded-lg border border-line bg-surface px-3 py-2 text-sm font-bold text-fg transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          Open project
        </a>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{submission.summary}</p>
      <form onSubmit={handleSubmit} className="mt-4 grid gap-3 border-t border-line pt-4">
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Review decision
          <select
            required
            value={decision}
            onChange={(event) =>
              setDecision(event.target.value as "" | "revision_requested" | "approved")
            }
            className="rounded-lg border border-line bg-surface px-3 py-2"
          >
            <option value="">Choose an outcome</option>
            <option value="revision_requested">Request revision</option>
            <option value="approved">Approve</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Feedback {decision === "revision_requested" ? "(required)" : "(optional)"}
          <textarea
            required={decision === "revision_requested"}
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
    </article>
  );
}
