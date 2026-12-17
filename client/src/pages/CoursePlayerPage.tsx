import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchLearningWorkspace, updateLearningResourceProgress, type LearningWorkspace } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type Lesson = LearningWorkspace["resources"][number];
type Module = { name: string; lessons: Lesson[] };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Turns a YouTube or Vimeo link into an embeddable URL. Anything else returns null (opened in a new tab). */
function toEmbedUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return `https://www.youtube.com/embed/${url.pathname.slice(1)}`;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = url.searchParams.get("v");
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === "vimeo.com") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

const safeHref = (raw: string | null) => (raw && /^https:\/\//i.test(raw) ? raw : null);

function Tick({ done, small }: { done: boolean; small?: boolean }) {
  const size = small ? "h-4 w-4" : "h-6 w-6";
  return done ? (
    <span className={`inline-flex ${size} shrink-0 items-center justify-center rounded-full bg-ok text-bg`} aria-label="Completed">
      <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
        <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  ) : (
    <span className={`inline-block ${size} shrink-0 rounded-full border-2 border-line`} aria-label="Not completed" />
  );
}

export function CoursePlayerPage() {
  useDocumentTitle("Course");
  const { cohortId = "" } = useParams();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [openModules, setOpenModules] = useState<Set<string>>(new Set());
  const [listOpen, setListOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setWorkspace(await fetchLearningWorkspace());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load this course.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const course = workspace?.courses.find((entry) => entry.cohortId === cohortId);

  const completed = useMemo(
    () =>
      new Set(
        (workspace?.resourceProgress ?? [])
          .filter((entry) => entry.learnerId === user?.id && entry.completedAt)
          .map((entry) => entry.resourceId)
      ),
    [workspace, user?.id]
  );

  // Lessons follow the order the instructor set; a module sits where its first lesson is.
  const modules: Module[] = useMemo(() => {
    const now = Date.now();
    const lessons = (workspace?.resources ?? [])
      .filter((r) => r.cohortId === cohortId && r.published && new Date(r.releaseAt).getTime() <= now)
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
          collator.compare(a.title, b.title)
      );
    const map = new Map<string, Lesson[]>();
    for (const lesson of lessons) map.set(lesson.module, [...(map.get(lesson.module) ?? []), lesson]);
    return [...map.entries()].map(([name, items]) => ({ name, lessons: items }));
  }, [workspace, cohortId]);

  const flat = useMemo(() => modules.flatMap((m) => m.lessons), [modules]);
  const done = flat.filter((l) => completed.has(l.id)).length;
  const percent = flat.length ? Math.round((done / flat.length) * 100) : 0;

  // Selected lesson: the one in the address bar, else the first unfinished one (resume), else the first.
  const requested = params.get("lesson");
  const current = flat.find((l) => l.id === requested) ?? flat.find((l) => !completed.has(l.id)) ?? flat[0];
  const currentIndex = current ? flat.indexOf(current) : -1;
  const next = currentIndex >= 0 ? flat[currentIndex + 1] : undefined;
  const currentModule = current?.module;

  useEffect(() => {
    if (currentModule) setOpenModules((prev) => (prev.has(currentModule) ? prev : new Set(prev).add(currentModule)));
  }, [currentModule]);

  const select = (id: string) => {
    setParams({ lesson: id }, { replace: false });
    setListOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function toggleComplete() {
    if (!current) return;
    setSaving(true);
    setError("");
    try {
      await updateLearningResourceProgress(current.id, { completed: !completed.has(current.id) });
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update progress.");
    } finally {
      setSaving(false);
    }
  }

  const needle = query.trim().toLowerCase();
  const visibleModules = modules
    .map((m) => ({ ...m, lessons: needle ? m.lessons.filter((l) => l.title.toLowerCase().includes(needle)) : m.lessons }))
    .filter((m) => m.lessons.length > 0);

  if (!workspace && !error) {
    return <p role="status" className="py-24 text-center text-sm text-muted">Loading…</p>;
  }
  if (workspace && !course) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <p className="text-fg">You are not enrolled in this course.</p>
        <Link to="/dashboard" className="mt-4 inline-block font-semibold text-accent underline-offset-4 hover:underline">
          Go to dashboard
        </Link>
      </div>
    );
  }

  const embed = current ? toEmbedUrl(current.url) : null;
  const href = current ? safeHref(current.url) : null;
  const fileUrl = current ? `/api/learning/resources/${current.id}/download` : "";
  const previewable = !!current?.fileName && /\.(pdf|png|jpe?g|gif|webp)$/i.test(current.fileName);

  const sidebar = (
    <aside className="rounded-2xl border border-line bg-surface lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <div className="border-b border-line p-5">
        <Link to="/dashboard" className="text-sm text-muted hover:text-fg">‹ Go to Dashboard</Link>
        <h1 className="mt-3 font-display text-xl font-bold text-fg">{course?.courseTitle}</h1>
        <p className="text-xs text-muted">{course?.cohortName}</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Course progress">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-sm text-fg"><strong>{percent}%</strong> complete · {done}/{flat.length} lessons</p>
      </div>
      <div className="p-4">
        <label htmlFor="lesson-search" className="sr-only">Search by lesson title</label>
        <input
          id="lesson-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by lesson title"
          className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm text-fg placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        />
      </div>
      <ul>
        {visibleModules.map((m) => {
          const moduleDone = m.lessons.filter((l) => completed.has(l.id)).length;
          const total = modules.find((x) => x.name === m.name)?.lessons.length ?? m.lessons.length;
          const allDone = moduleDone === total && total > 0;
          const open = needle ? true : openModules.has(m.name);
          return (
            <li key={m.name} className="border-t border-line">
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setOpenModules((prev) => {
                    const copy = new Set(prev);
                    if (copy.has(m.name)) copy.delete(m.name);
                    else copy.add(m.name);
                    return copy;
                  })
                }
                className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-surface-2"
              >
                <Tick done={allDone} />
                <span className="flex-1 font-semibold text-fg">{m.name}</span>
                <span className="text-xs text-muted">{moduleDone}/{total}</span>
                <span aria-hidden="true" className={`text-muted transition ${open ? "rotate-180" : ""}`}>⌄</span>
              </button>
              {open && (
                <ul className="pb-2">
                  {m.lessons.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        onClick={() => select(l.id)}
                        aria-current={current?.id === l.id ? "true" : undefined}
                        className={`flex w-full items-start gap-3 px-6 py-2.5 text-left text-sm hover:bg-surface-2 ${current?.id === l.id ? "bg-surface-2 font-semibold text-fg" : "text-muted"}`}
                      >
                        <span className="mt-0.5"><Tick done={completed.has(l.id)} small /></span>
                        <span>{l.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
        {visibleModules.length === 0 && (
          <li className="border-t border-line p-5 text-sm text-muted">
            {flat.length === 0 ? "Lessons will appear here once your instructor releases them." : "No lessons match your search."}
          </li>
        )}
      </ul>
    </aside>
  );

  return (
    <section className="bg-bg py-8 sm:py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {error && <p role="alert" className="mb-4 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">{error}</p>}
        <button
          type="button"
          onClick={() => setListOpen((v) => !v)}
          aria-expanded={listOpen}
          className="mb-4 w-full rounded-lg border border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-fg lg:hidden"
        >
          {listOpen ? "Hide lessons" : `Lessons · ${percent}% complete`}
        </button>
        <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div className={listOpen ? "block" : "hidden lg:block"}>{sidebar}</div>

          <main className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
            {current ? (
              <>
                <header className="border-b border-line p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                    {current.module} · {current.kind}{current.required ? " · Required" : ""}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold text-fg">{current.title}</h2>
                  {current.description && <p className="mt-2 text-sm leading-6 text-muted">{current.description}</p>}
                  {current.changeNote && <p className="mt-2 text-xs text-muted">Updated: {current.changeNote}</p>}
                </header>

                <div className="bg-surface-2">
                  {current.fileName ? (
                    previewable ? (
                      <iframe
                        key={current.id}
                        title={current.title}
                        src={`${fileUrl}?inline=1`}
                        className="h-[70vh] w-full border-0 bg-surface-2"
                      />
                    ) : null
                  ) : embed ? (
                    <iframe
                      key={current.id}
                      title={current.title}
                      src={embed}
                      allow="fullscreen; picture-in-picture"
                      allowFullScreen
                      className="aspect-video w-full border-0"
                    />
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3 p-5 text-sm">
                    {current.fileName && (
                      <>
                        <a href={fileUrl} className="rounded-lg border border-line px-4 py-2 font-semibold text-fg hover:bg-surface">
                          Download {current.fileName}
                        </a>
                        {previewable && (
                          <span className="text-xs text-muted">If the preview is blank, use the download button.</span>
                        )}
                      </>
                    )}
                    {!current.fileName && href && !embed && (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-line px-4 py-2 font-semibold text-fg hover:bg-surface">
                        Open resource in a new tab
                      </a>
                    )}
                    {!current.fileName && !href && <span className="text-muted">This lesson has no attached content.</span>}
                  </div>
                </div>

                <footer className="flex flex-wrap items-center justify-center gap-3 border-t border-line p-4">
                  <button
                    type="button"
                    onClick={() => void toggleComplete()}
                    disabled={saving}
                    className="min-h-11 rounded-lg border border-line px-5 text-sm font-bold uppercase tracking-wide text-fg hover:bg-surface-2 disabled:opacity-60"
                  >
                    {completed.has(current.id) ? "Mark incomplete" : "Mark complete"}
                  </button>
                  <button
                    type="button"
                    disabled={!next}
                    onClick={() => next && select(next.id)}
                    className="min-h-11 rounded-lg bg-brand px-5 text-sm font-bold uppercase tracking-wide text-brand-fg hover:brightness-105 disabled:opacity-50"
                  >
                    {next ? "Continue →" : "Last lesson"}
                  </button>
                </footer>
              </>
            ) : (
              <p className="p-8 text-sm text-muted">Lessons will appear here once your instructor releases them.</p>
            )}
          </main>
        </div>
      </div>
    </section>
  );
}
