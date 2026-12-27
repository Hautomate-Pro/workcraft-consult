import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { ProjectGroupDiscussion } from "../components/ProjectGroupDiscussion";
import { GroupDeliverableWorkspace } from "../components/GroupDeliverableWorkspace";
import {
  fetchLearningWorkspace,
  savePortfolioEntry,
  submitProjectWork,
  updateLearningResourceProgress,
  updateMilestoneProgress,
  type LearningWorkspace,
  type ProjectGroup,
  type ProjectSubmission,
  type ProjectMilestone,
  type PortfolioEntry,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function DashboardPage() {
  useDocumentTitle("Dashboard");
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progressSavingId, setProgressSavingId] = useState("");

  async function reloadWorkspace() {
    setWorkspace(await fetchLearningWorkspace());
  }

  useEffect(() => {
    let active = true;
    fetchLearningWorkspace()
      .then((data) => {
        if (active) setWorkspace(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your learning.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const firstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;
  const isInstructor = user.role === "instructor";
  const resourcesByModule = new Map<
    string,
    {
      name: string;
      courseTitle: string | undefined;
      cohortName: string | undefined;
      classGroupName: string | undefined;
      resources: NonNullable<typeof workspace>["resources"];
    }
  >();
  for (const resource of workspace?.resources ?? []) {
    const course = workspace?.courses.find(
      (item) =>
        item.cohortId === resource.cohortId &&
        (!resource.classGroupId || item.classGroupId === resource.classGroupId)
    );
    const moduleKey = `${resource.cohortId}:${resource.classGroupId ?? "cohort"}:${resource.module}`;
    const moduleGroup = resourcesByModule.get(moduleKey) ?? {
      name: resource.module,
      courseTitle: course?.courseTitle,
      cohortName: course?.cohortName,
      classGroupName: resource.classGroupId ? course?.classGroupName ?? undefined : undefined,
      resources: [],
    };
    moduleGroup.resources.push(resource);
    resourcesByModule.set(moduleKey, moduleGroup);
  }
  const completedResourceIds = new Set(
    workspace?.resourceProgress
      .filter((progress) => progress.learnerId === user.id && progress.completedAt)
      .map((progress) => progress.resourceId) ?? []
  );
  const upcomingSessions =
    workspace?.classSessions.filter(
      (session) => new Date(session.endsAt).getTime() >= Date.now()
    ).slice(0, 5) ?? [];
  const recentSessions = isInstructor
    ? []
    : [...(workspace?.classSessions ?? [])]
        .filter((session) => new Date(session.endsAt).getTime() < Date.now())
        .sort((a, b) => new Date(b.endsAt).getTime() - new Date(a.endsAt).getTime())
        .slice(0, 5);

  async function toggleResourceCompletion(resourceId: string) {
    setProgressSavingId(resourceId);
    setError("");
    try {
      await updateLearningResourceProgress(resourceId, {
        completed: !completedResourceIds.has(resourceId),
      });
      await reloadWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update lesson progress.");
    } finally {
      setProgressSavingId("");
    }
  }

  return (
    <>
      <PageHero
        eyebrow={isInstructor ? "Instructor workspace" : "Learner dashboard"}
        title={`Welcome, ${firstName}`}
        description={
          isInstructor
            ? "Your assigned cohorts, learning resources and project work."
            : "Your courses, learning resources, project work and cohort updates."
        }
      />
      <section className="bg-bg py-14 sm:py-16">
        <Container className="max-w-5xl">
          <div className="mb-6 flex flex-wrap justify-end gap-x-6 gap-y-2">
            {!isInstructor && (
              <Link to="/my-portfolio" className="text-sm font-semibold text-accent underline-offset-4 hover:underline">
                My portfolio →
              </Link>
            )}
            <Link to="/gradebook" className="text-sm font-semibold text-accent underline-offset-4 hover:underline">
              {isInstructor ? "Open gradebook" : "View my results"} →
            </Link>
          </div>
          {error && (
            <p role="alert" className="mb-6 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">
              {error}
            </p>
          )}
          {loading ? (
            <p role="status" className="py-12 text-center text-sm text-muted">Loading your learning…</p>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr]">
              <div className="space-y-6">
                <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
                  <h2 className="font-display text-lg font-bold text-fg">
                    {isInstructor ? "Assigned cohorts" : "My learning"}
                  </h2>
                  {workspace?.courses.length ? (
                    <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                      {workspace.courses.map((course) => (
                        <li
                          key={`${course.cohortId}-${course.classGroupId}-${course.projectGroupId}-${course.membershipRole}`}
                          className="rounded-xl border border-line bg-surface-2 p-4"
                        >
                          <h3 className="font-semibold text-fg">{course.courseTitle}</h3>
                          <p className="mt-1 text-sm text-muted">{course.cohortName}</p>
                          {course.classGroupName && (
                            <p className="mt-1 text-xs text-muted">Class group: {course.classGroupName}</p>
                          )}
                          {course.projectGroupName && (
                            <p className="mt-1 text-xs text-muted">Project group: {course.projectGroupName}</p>
                          )}
                          <p className="mt-2 text-xs capitalize text-muted">{course.cohortStatus}</p>
                          {!isInstructor && course.cohortId && course.membershipRole === "learner" && (() => {
                            const lessons = (workspace?.resources ?? []).filter(
                              (resource) => resource.cohortId === course.cohortId
                            );
                            const done = lessons.filter((resource) => completedResourceIds.has(resource.id)).length;
                            const percent = lessons.length ? Math.round((done / lessons.length) * 100) : 0;
                            return (
                              <div className="mt-4">
                                <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                                  <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
                                </div>
                                <p className="mt-1 text-xs text-muted">
                                  {percent}% complete · {done}/{lessons.length} lessons
                                </p>
                                <Link
                                  to={`/learn/${course.cohortId}`}
                                  className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg transition hover:brightness-105"
                                >
                                  {done > 0 ? "Resume course" : "Start course"}
                                </Link>
                              </div>
                            );
                          })()}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      {isInstructor
                        ? "No cohorts are assigned to you yet."
                        : "Your courses will appear here after you are approved and assigned to a cohort."}
                    </p>
                  )}
                </section>

                <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-fg">Course resources</h2>
                    <span className="text-xs text-muted">{workspace?.resources.length ?? 0} available</span>
                  </div>
                  {resourcesByModule.size > 0 ? (
                    <div className="mt-4 space-y-5">
                      {[...resourcesByModule.entries()].map(([moduleKey, moduleGroup]) => {
                        const { resources } = moduleGroup;
                        const completedCount = resources.filter((resource) =>
                          completedResourceIds.has(resource.id)
                        ).length;
                        return (
                          <section key={moduleKey} className="rounded-xl border border-line bg-surface-2 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                {moduleGroup.courseTitle && (
                                  <p className="text-xs text-muted">
                                    {moduleGroup.courseTitle} · {moduleGroup.cohortName}
                                    {moduleGroup.classGroupName ? ` · ${moduleGroup.classGroupName}` : ""}
                                  </p>
                                )}
                                <h3 className="mt-1 font-semibold text-fg">{moduleGroup.name}</h3>
                              </div>
                              <span className="text-xs text-muted">
                                {completedCount} of {resources.length} resources completed
                              </span>
                            </div>
                            <ul className="mt-2 divide-y divide-line">
                              {resources.map((resource) => {
                                const completed = completedResourceIds.has(resource.id);
                                return (
                                  <li key={resource.resourceKey} className="py-4 first:pt-3 last:pb-1">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                      <div>
                                        <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                                          {resource.kind}{resource.required ? " · Required" : ""}
                                        </p>
                                        <h4 className="mt-1 font-semibold text-fg">{resource.title}</h4>
                                        {resource.description && (
                                          <p className="mt-1 text-sm leading-6 text-muted">{resource.description}</p>
                                        )}
                                        {resource.fileName && (
                                          <p className="mt-1 text-xs text-muted">
                                            File: {resource.fileName}
                                          </p>
                                        )}
                                        {resource.changeNote && (
                                          <p className="mt-2 text-xs text-muted">
                                            Updated in version {resource.version}: {resource.changeNote}
                                          </p>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <a
                                          href={
                                            resource.fileName
                                              ? `/api/learning/resources/${resource.id}/download`
                                              : resource.url ?? undefined
                                          }
                                          target="_blank"
                                          rel="noreferrer"
                                          aria-disabled={!resource.fileName && !resource.url}
                                          className={`inline-flex min-h-9 items-center rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                                            !resource.fileName && !resource.url ? "pointer-events-none opacity-50" : ""
                                          }`}
                                        >
                                          {resource.fileName ? "Download file" : "Open resource"}
                                        </a>
                                        {user.role === "learner" && (
                                          <button
                                            type="button"
                                            disabled={progressSavingId === resource.id}
                                            onClick={() => void toggleResourceCompletion(resource.id)}
                                            className={`min-h-9 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-60 ${
                                              completed
                                                ? "border border-line text-fg"
                                                : "bg-brand text-brand-fg"
                                            }`}
                                          >
                                            {progressSavingId === resource.id
                                              ? "Saving…"
                                              : completed
                                                ? "Completed · Undo"
                                                : "Mark complete"}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          </section>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      Published materials will appear here when your instructor releases them.
                    </p>
                  )}
                </section>

                {!isInstructor && (
                  <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
                    <h2 className="font-display text-lg font-bold text-fg">Project work</h2>
                    <p className="mt-2 text-sm leading-6 text-muted">
                      Work with your project group to submit each milestone. Your instructor can request changes or accept the final version.
                    </p>
                    {workspace?.projectGroups.length ? (
                      <div className="mt-5 space-y-4">
                        {workspace.projectGroups.map((projectGroup) => {
                          const submission = workspace.projectSubmissions.find(
                            (item) => item.projectGroupId === projectGroup.id
                          );
                          const portfolioEntry = submission
                            ? workspace.portfolioEntries.find(
                                (entry) => entry.submissionId === submission.id
                              )
                            : undefined;
                          const milestones = workspace.projectMilestones.filter(
                            (milestone) => milestone.projectGroupId === projectGroup.id
                          );
                          return (
                            <div key={projectGroup.id} className="space-y-4">
                              <p className="text-sm font-semibold text-fg">Personal project record (optional)</p>
                              <ProjectSubmissionCard
                                projectGroup={projectGroup}
                                submission={submission}
                                onSaved={reloadWorkspace}
                              />
                              <ProjectGroupDiscussion projectGroupId={projectGroup.id} />
                              {submission?.status === "approved" && (
                                <PortfolioEntryCard
                                  learnerId={user.id}
                                  submission={submission}
                                  entry={portfolioEntry}
                                  onSaved={reloadWorkspace}
                                />
                              )}
                              {milestones.length ? (
                                milestones.map((milestone) => {
                                  const deliverable = workspace.groupDeliverables.find(
                                    (item) => item.milestoneId === milestone.id
                                  );
                                  return (
                                    <div key={milestone.id} className="space-y-4">
                                      <GroupDeliverableWorkspace
                                        projectGroupId={projectGroup.id}
                                        milestone={milestone}
                                        deliverable={deliverable}
                                        versions={workspace.groupDeliverableVersions.filter(
                                          (version) => version.deliverableId === deliverable?.id
                                        )}
                                        onSaved={reloadWorkspace}
                                      />
                                      <MilestoneProgressCard
                                        milestone={milestone}
                                        progress={workspace.milestoneProgress.find(
                                          (item) => item.milestoneId === milestone.id
                                        )}
                                        onSaved={reloadWorkspace}
                                      />
                                    </div>
                                  );
                                })
                              ) : (
                                <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">
                                  Your instructor has not created a project milestone yet. Group deliverables will appear here once they do.
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted">
                        Project briefs will appear here after you are assigned to a project group.
                      </p>
                    )}
                  </section>
                )}
              </div>

              <aside className="space-y-6">
                <section className="rounded-2xl border border-line bg-surface p-6">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-bold text-fg">Upcoming class sessions</h2>
                    {isInstructor && (
                      <Button to="/instructor/sessions" className="min-h-9 px-3 py-2 text-xs">
                        Manage
                      </Button>
                    )}
                  </div>
                  {upcomingSessions.length ? (
                    <ul className="mt-4 space-y-4">
                      {upcomingSessions.map((session) => (
                        <li key={session.id} className="border-l-2 border-brand pl-3">
                          <h3 className="font-semibold text-fg">{session.title}</h3>
                          <p className="mt-1 text-xs text-muted">
                            {session.courseTitle} · {session.cohortName} · {session.classGroupName}
                          </p>
                          <p className="mt-1 text-sm text-muted">
                            {new Date(session.startsAt).toLocaleString()} –{" "}
                            {new Date(session.endsAt).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                          {session.location && (
                            <p className="mt-1 text-xs text-muted">Location: {session.location}</p>
                          )}
                          {session.meetingUrl && (
                            <a
                              href={session.meetingUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex text-sm font-semibold text-accent underline-offset-4 hover:underline"
                            >
                              Join session
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      No upcoming class sessions have been scheduled for your groups.
                    </p>
                  )}
                  {recentSessions.length > 0 && (
                    <div className="mt-5 border-t border-line pt-4">
                      <h3 className="text-sm font-bold text-fg">Recent attendance</h3>
                      <ul className="mt-3 space-y-3">
                        {recentSessions.map((session) => {
                          const record = workspace?.sessionAttendance.find(
                            (attendance) =>
                              attendance.sessionId === session.id &&
                              attendance.learnerId === user.id
                          );
                          return (
                            <li key={session.id} className="flex items-start justify-between gap-3 text-sm">
                              <div>
                                <p className="font-semibold text-fg">{session.title}</p>
                                <p className="mt-1 text-xs text-muted">
                                  {session.classGroupName} · {new Date(session.startsAt).toLocaleDateString()}
                                </p>
                              </div>
                              <span className="shrink-0 capitalize text-muted">
                                {record?.status ?? "Not recorded"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </section>
                <section className="rounded-2xl border border-line bg-surface p-6">
                  <h2 className="font-display text-lg font-bold text-fg">Announcements</h2>
                  {workspace?.announcements.length ? (
                    <ul className="mt-4 space-y-4">
                      {workspace.announcements.map((announcement) => (
                        <li key={announcement.id} className="border-l-2 border-brand pl-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-fg">{announcement.title}</h3>
                            {announcement.mentioned && (
                              <span className="rounded-full bg-brand/15 px-2 py-0.5 text-xs font-semibold text-accent">
                                Mentioned you
                              </span>
                            )}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">
                            {announcement.body}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-muted">No announcements yet.</p>
                  )}
                </section>
              </aside>
            </div>
          )}

          <div className="mt-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
            <h2 className="font-display text-lg font-bold text-fg">Your account</h2>
            <dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Name</dt>
                <dd className="mt-1 font-semibold text-fg">{user.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Email</dt>
                <dd className="mt-1 break-all font-semibold text-fg">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Account type</dt>
                <dd className="mt-1 font-semibold capitalize text-fg">{user.role}</dd>
              </div>
            </dl>
            {user.role === "admin" && (
              <div className="mt-6">
                <Button to="/admin">Open admin</Button>
              </div>
            )}
            {isInstructor && (
              <div className="mt-6 flex flex-wrap gap-3">
                <Button to="/instructor/resources">Manage course resources</Button>
                <Button to="/instructor/sessions">Manage class sessions</Button>
                <Button to="/instructor/projects">Review project submissions</Button>
              </div>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}

function ProjectSubmissionCard({
  projectGroup,
  submission,
  onSaved,
}: {
  projectGroup: ProjectGroup;
  submission?: ProjectSubmission;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(submission?.title ?? "");
  const [summary, setSummary] = useState(submission?.summary ?? "");
  const [url, setUrl] = useState(submission?.url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await submitProjectWork({
        projectGroupId: projectGroup.id,
        title,
        summary,
        url,
      });
      await onSaved();
      setMessage("Your project work was submitted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit your project work.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            {projectGroup.cohortName}
          </p>
          <h3 className="mt-1 font-semibold text-fg">{projectGroup.name}</h3>
        </div>
        {submission && (
          <span className="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold capitalize text-accent">
            {submission.status.replace(/_/g, " ")}
          </span>
        )}
      </div>
      {projectGroup.brief && (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{projectGroup.brief}</p>
      )}
      {submission?.reviewerFeedback && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-3">
          <h4 className="text-sm font-semibold text-fg">Instructor feedback</h4>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">
            {submission.reviewerFeedback}
          </p>
        </div>
      )}
      {submission?.status === "approved" && (
        <p className="mt-3 text-sm text-muted">
          This submission is approved. Contact your instructor if you need to make a change.
        </p>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-bad">{error}</p>}
      {message && <p role="status" className="mt-4 text-sm text-accent">{message}</p>}
      <form onSubmit={handleSubmit} className="mt-4">
        <fieldset disabled={saving || submission?.status === "approved"} className="grid gap-3">
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Project title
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
            Project link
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
            Summary
            <textarea
              required
              maxLength={5000}
              rows={4}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={saving || submission?.status === "approved"}
            className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
          >
            {saving ? "Submitting…" : submission ? "Update submission" : "Submit project"}
          </button>
        </fieldset>
      </form>
    </article>
  );
}

function MilestoneProgressCard({
  milestone,
  progress,
  onSaved,
}: {
  milestone: ProjectMilestone;
  progress?: {
    status: "not_started" | "in_progress" | "completed";
    note: string | null;
  };
  onSaved: () => Promise<void>;
}) {
  const [status, setStatus] = useState<
    "not_started" | "in_progress" | "completed"
  >(progress?.status ?? "not_started");
  const [note, setNote] = useState(progress?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await updateMilestoneProgress(milestone.id, {
        status,
        note: note.trim() || undefined,
      });
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update milestone progress.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-fg">{milestone.title}</h3>
          {milestone.description && (
            <p className="mt-1 text-sm leading-6 text-muted">{milestone.description}</p>
          )}
        </div>
        {milestone.dueAt && (
          <span className="text-xs text-muted">
            Due {new Date(milestone.dueAt).toLocaleString()}
          </span>
        )}
      </div>
      <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Status
          <select
            value={status}
            onChange={(event) =>
              setStatus(
                event.target.value as "not_started" | "in_progress" | "completed"
              )
            }
            className="rounded-lg border border-line bg-surface px-3 py-2"
          >
            <option value="not_started">Not started</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Progress note (optional)
          <input
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="rounded-lg border border-line bg-surface px-3 py-2"
          />
        </label>
        {error && <p role="alert" className="text-sm text-bad sm:col-span-2">{error}</p>}
        <button disabled={saving} className="min-h-10 justify-self-start rounded-lg border border-line bg-surface px-4 py-2 text-sm font-bold text-fg disabled:opacity-60">
          {saving ? "Saving…" : "Update progress"}
        </button>
      </form>
    </article>
  );
}

function PortfolioEntryCard({
  learnerId,
  submission,
  entry,
  onSaved,
}: {
  learnerId: string;
  submission: ProjectSubmission;
  entry?: PortfolioEntry;
  onSaved: () => Promise<void>;
}) {
  const [reflection, setReflection] = useState(entry?.reflection ?? "");
  const [evidenceUrl, setEvidenceUrl] = useState(entry?.evidenceUrl ?? "");
  const [isPublic, setIsPublic] = useState(entry?.isPublic ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await savePortfolioEntry(submission.id, {
        reflection,
        evidenceUrl: evidenceUrl.trim() || undefined,
        isPublic,
      });
      await onSaved();
      setMessage(isPublic ? "Portfolio entry saved and shared." : "Portfolio entry saved privately.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your portfolio entry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h3 className="font-semibold text-fg">Add approved work to your portfolio</h3>
      <p className="mt-1 text-sm leading-6 text-muted">
        Add a reflection and optional evidence link. Portfolio entries stay private unless you choose to share them.
      </p>
      <form onSubmit={handleSubmit} className="mt-4 grid gap-3">
        <label className="grid gap-1 text-sm font-semibold text-fg">
          What did you learn or contribute?
          <textarea
            required
            maxLength={5000}
            rows={4}
            value={reflection}
            onChange={(event) => setReflection(event.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
          />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Supporting evidence link (optional)
          <input
            type="url"
            maxLength={2048}
            value={evidenceUrl}
            onChange={(event) => setEvidenceUrl(event.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
          />
        </label>
        <label className="flex items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(event) => setIsPublic(event.target.checked)}
            className="mt-1"
          />
          <span>
            Include this entry in my portfolio
            <span className="mt-1 block text-xs leading-5 text-muted">
              Visitors only see it when your portfolio is shared. Private until you choose otherwise.
            </span>
          </span>
        </label>
        {isPublic && (
          <p className="text-sm text-muted">
            Choose who can see your portfolio, edit your profile and get your link in{" "}
            <Link to="/my-portfolio" className="font-semibold text-accent underline-offset-4 hover:underline">
              My portfolio
            </Link>
            .
          </p>
        )}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {message && <p role="status" className="text-sm text-accent">{message}</p>}
        <button
          disabled={saving}
          className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
        >
          {saving ? "Saving…" : entry ? "Update portfolio entry" : "Save portfolio entry"}
        </button>
      </form>
    </article>
  );
}
