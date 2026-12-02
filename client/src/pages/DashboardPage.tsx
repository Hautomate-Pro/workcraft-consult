import { useEffect, useState } from "react";
import { Button } from "../components/Button";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { fetchLearningWorkspace, type LearningWorkspace } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function DashboardPage() {
  useDocumentTitle("Dashboard");
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  return (
    <>
      <PageHero
        eyebrow={isInstructor ? "Instructor workspace" : "Learner dashboard"}
        title={`Welcome, ${firstName}`}
        description={
          isInstructor
            ? "Your assigned cohorts and learning resources."
            : "Your courses, learning resources and cohort updates."
        }
      />
      <section className="bg-bg py-14 sm:py-16">
        <Container className="max-w-5xl">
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
                        <li key={`${course.cohortId}-${course.classGroupId}`} className="rounded-xl border border-line bg-surface-2 p-4">
                          <h3 className="font-semibold text-fg">{course.courseTitle}</h3>
                          <p className="mt-1 text-sm text-muted">{course.cohortName}</p>
                          <p className="mt-2 text-xs capitalize text-muted">{course.cohortStatus}</p>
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
                  {workspace?.resources.length ? (
                    <ul className="mt-4 divide-y divide-line">
                      {workspace.resources.map((resource) => (
                        <li key={resource.resourceKey} className="py-4 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                                {resource.module}{resource.required ? " · Required" : ""}
                              </p>
                              <h3 className="mt-1 font-semibold text-fg">{resource.title}</h3>
                              {resource.description && (
                                <p className="mt-1 text-sm leading-6 text-muted">{resource.description}</p>
                              )}
                              {resource.changeNote && (
                                <p className="mt-2 text-xs text-muted">
                                  Updated in version {resource.version}: {resource.changeNote}
                                </p>
                              )}
                            </div>
                            <a
                              href={resource.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              Open resource
                            </a>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      Published materials will appear here when your instructor releases them.
                    </p>
                  )}
                </section>
              </div>

              <aside className="space-y-6">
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
              <div className="mt-6">
                <Button to="/instructor/resources">Manage course resources</Button>
              </div>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
