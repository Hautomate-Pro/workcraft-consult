import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createRubric,
  fetchLearningSetup,
  fetchRubrics,
  setRubricArchived,
  type LearningSetup,
  type Rubric,
} from "../lib/api";

type Row = { title: string; maxPoints: string };
const emptyRow = (): Row => ({ title: "", maxPoints: "10" });
const input = "rounded-lg border border-line bg-surface-2 px-3 py-2";

export function RubricsPanel() {
  const [courses, setCourses] = useState<LearningSetup["courses"]>([]);
  const [rubrics, setRubrics] = useState<Rubric[]>([]);
  const [courseId, setCourseId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow(), emptyRow()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [setup, list] = await Promise.all([fetchLearningSetup(), fetchRubrics({ includeArchived: true })]);
      setCourses(setup.courses);
      setRubrics(list);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load rubrics.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const total = rows.reduce((sum, r) => sum + (Number.parseInt(r.maxPoints, 10) || 0), 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const criteria = rows.map((r) => ({ title: r.title.trim(), maxPoints: Number.parseInt(r.maxPoints, 10) }));
    if (criteria.some((c) => c.title.length < 2 || !Number.isInteger(c.maxPoints) || c.maxPoints < 1 || c.maxPoints > 100)) {
      setError("Every criterion needs a title and 1 to 100 points.");
      return;
    }
    setSaving(true);
    try {
      await createRubric({ courseId, name: name.trim(), description: description.trim() || undefined, criteria });
      setName("");
      setDescription("");
      setRows([emptyRow(), emptyRow()]);
      setMessage("Rubric created.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the rubric.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(rubric: Rubric) {
    setError("");
    try {
      await setRubricArchived(rubric.id, !rubric.archivedAt);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the rubric.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-fg">Create a rubric</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          A rubric belongs to a course and can be attached to any of its project milestones. Instructors then score each
          criterion. Once scores exist, a rubric&apos;s criteria are locked, so create a new one to change them.
        </p>
        <form onSubmit={submit} className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Course
            <select required value={courseId} onChange={(e) => setCourseId(e.target.value)} className={input}>
              <option value="">Select a course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Rubric name
            <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={input} />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-fg">
            Description (optional)
            <textarea maxLength={1000} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
          </label>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold text-fg">Criteria</legend>
            {rows.map((row, index) => (
              <div key={index} className="grid grid-cols-[1fr_5.5rem_auto] items-center gap-2">
                <input
                  aria-label={`Criterion ${index + 1} title`}
                  placeholder="e.g. Scope definition"
                  maxLength={200}
                  value={row.title}
                  onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, title: e.target.value } : r)))}
                  className={input}
                />
                <input
                  aria-label={`Criterion ${index + 1} maximum points`}
                  type="number"
                  min={1}
                  max={100}
                  value={row.maxPoints}
                  onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, maxPoints: e.target.value } : r)))}
                  className={input}
                />
                <button
                  type="button"
                  disabled={rows.length === 1}
                  aria-label={`Remove criterion ${index + 1}`}
                  onClick={() => setRows(rows.filter((_, i) => i !== index))}
                  className="h-10 w-10 rounded-lg border border-line text-fg hover:bg-surface-2 disabled:opacity-30"
                >
                  ×
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={rows.length >= 20}
                onClick={() => setRows([...rows, emptyRow()])}
                className="text-sm font-semibold text-accent underline-offset-4 hover:underline disabled:opacity-40"
              >
                + Add criterion
              </button>
              <span className="text-xs text-muted">Total: {total} points</span>
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          {message && <p role="status" className="text-sm text-ok">{message}</p>}
          <button disabled={saving} className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">
            {saving ? "Creating…" : "Create rubric"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-fg">Rubrics</h2>
        {rubrics.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No rubrics yet.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {rubrics.map((rubric) => (
              <li key={rubric.id} className={`rounded-xl border border-line bg-surface-2 p-4 ${rubric.archivedAt ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-fg">{rubric.name}</p>
                    <p className="text-xs text-muted">
                      {rubric.courseTitle} · {rubric.criteria.reduce((s, c) => s + c.maxPoints, 0)} points
                      {rubric.archivedAt ? " · Archived" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleArchive(rubric)}
                    className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface"
                  >
                    {rubric.archivedAt ? "Restore" : "Archive"}
                  </button>
                </div>
                <ul className="mt-3 space-y-1 text-sm text-muted">
                  {rubric.criteria.map((c) => (
                    <li key={c.id} className="flex justify-between gap-3">
                      <span>{c.title}</span>
                      <span>{c.maxPoints}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
