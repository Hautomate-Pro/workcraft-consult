import { useEffect, useMemo, useState } from "react";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { fetchGradebook, type GradebookEntry } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";

const pct = (e: GradebookEntry) => (e.maxPoints ? Math.round((e.totalPoints / e.maxPoints) * 100) : 0);
const when = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString();
};

export function GradebookPage() {
  useDocumentTitle("Gradebook");
  const { user } = useAuth();
  const isLearner = user?.role === "learner";
  const [entries, setEntries] = useState<GradebookEntry[] | null>(null);
  const [error, setError] = useState("");
  const [group, setGroup] = useState("");

  useEffect(() => {
    fetchGradebook()
      .then(setEntries)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load the gradebook."));
  }, []);

  const groups = useMemo(
    () => [...new Map((entries ?? []).map((e) => [e.projectGroupId, `${e.cohortName} · ${e.projectGroupName}`])).entries()],
    [entries]
  );
  const shown = (entries ?? []).filter((e) => !group || e.projectGroupId === group);
  const average = shown.length ? Math.round(shown.reduce((sum, e) => sum + pct(e), 0) / shown.length) : null;

  return (
    <>
      <PageHero
        eyebrow="Gradebook"
        title={isLearner ? "My results" : "Assessment results"}
        description={
          isLearner
            ? "Scores and feedback for your assessed project deliverables."
            : "Scored group deliverables for the project groups you can access."
        }
      />
      <section className="bg-bg py-12 sm:py-16">
        <Container className="max-w-4xl">
          {error && <p role="alert" className="mb-6 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">{error}</p>}
          {!entries && !error && <p role="status" className="text-sm text-muted">Loading…</p>}
          {entries && entries.length === 0 && (
            <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
              Nothing has been scored yet. Results appear here once a deliverable is assessed against a rubric.
            </p>
          )}
          {entries && entries.length > 0 && (
            <>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Average</p>
                  <p className="font-display text-3xl font-bold text-fg">{average}%</p>
                  <p className="text-xs text-muted">{shown.length} assessed deliverable{shown.length === 1 ? "" : "s"}</p>
                </div>
                {!isLearner && groups.length > 1 && (
                  <label className="grid gap-1 text-sm font-semibold text-fg">
                    Project group
                    <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                      <option value="">All groups</option>
                      {groups.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="space-y-5">
                {shown.map((e) => (
                  <article key={e.assessmentId} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                          {e.courseTitle} · {e.projectGroupName} · {e.milestoneTitle}
                        </p>
                        <h2 className="mt-1 font-display text-lg font-bold text-fg">{e.deliverableTitle}</h2>
                        <p className="mt-1 text-xs capitalize text-muted">
                          {e.status.replace(/_/g, " ")} · version {e.version} · {e.rubricName} · {when(e.updatedAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-2xl font-bold text-fg">{e.totalPoints}/{e.maxPoints}</p>
                        <p className="text-sm text-muted">{pct(e)}%</p>
                      </div>
                    </div>
                    <table className="mt-4 w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs uppercase tracking-wider text-muted">
                          <th className="pb-2 font-semibold">Criterion</th>
                          <th className="pb-2 text-right font-semibold">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {e.criteria.map((c) => (
                          <tr key={c.criterionId}>
                            <td className="py-2 pr-3 text-fg">
                              {c.title}
                              {c.comment && <p className="mt-0.5 text-xs text-muted">{c.comment}</p>}
                            </td>
                            <td className="py-2 text-right align-top text-fg">{c.points}/{c.maxPoints}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {e.groupFeedback && (
                      <div className="mt-4 rounded-lg bg-surface-2 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Feedback for the group</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-fg">{e.groupFeedback}</p>
                      </div>
                    )}
                    {e.learnerFeedback.map((f) => (
                      <div key={f.learnerId} className="mt-3 rounded-lg bg-surface-2 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                          {isLearner ? "Private feedback for you" : `Private feedback for ${f.learnerName}`}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-fg">{f.message}</p>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
            </>
          )}
        </Container>
      </section>
    </>
  );
}
