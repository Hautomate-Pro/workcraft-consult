import { useState, type FormEvent } from "react";
import { saveDeliverableAssessment, type DeliverableAssessment } from "../lib/api";

type Props = {
  deliverableId: string;
  context: DeliverableAssessment;
  initialStatus: "changes_requested" | "accepted" | "";
  onSaved: () => Promise<void>;
};

const field = "rounded-lg border border-line bg-surface px-3 py-2";

export function RubricReviewForm({ deliverableId, context, initialStatus, onSaved }: Props) {
  const rubric = context.rubric;
  const existing = context.assessment;
  const [points, setPoints] = useState<Record<string, string>>(() =>
    Object.fromEntries((rubric?.criteria ?? []).map((c) => [c.id, String(existing?.scores.find((s) => s.criterionId === c.id)?.points ?? "")]))
  );
  const [comments, setComments] = useState<Record<string, string>>(() =>
    Object.fromEntries((rubric?.criteria ?? []).map((c) => [c.id, existing?.scores.find((s) => s.criterionId === c.id)?.comment ?? ""]))
  );
  const [decision, setDecision] = useState<"" | "changes_requested" | "accepted">(initialStatus);
  const [groupFeedback, setGroupFeedback] = useState(existing?.groupFeedback ?? "");
  const [personal, setPersonal] = useState<Record<string, string>>(() =>
    Object.fromEntries(context.learners.map((l) => [l.userId, existing?.learnerFeedback.find((f) => f.learnerId === l.userId)?.message ?? ""]))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  if (!rubric) return null;
  const max = rubric.criteria.reduce((sum, c) => sum + c.maxPoints, 0);
  const total = rubric.criteria.reduce((sum, c) => sum + (Number.parseInt(points[c.id] ?? "", 10) || 0), 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rubric || !decision) return;
    setError("");
    setMessage("");
    const scores = [];
    for (const c of rubric.criteria) {
      const value = Number.parseInt(points[c.id] ?? "", 10);
      if (!Number.isInteger(value) || value < 0 || value > c.maxPoints) {
        setError(`Enter 0 to ${c.maxPoints} points for "${c.title}".`);
        return;
      }
      scores.push({ criterionId: c.id, points: value, comment: comments[c.id]?.trim() || undefined });
    }
    setSaving(true);
    try {
      await saveDeliverableAssessment(deliverableId, {
        status: decision,
        scores,
        groupFeedback: groupFeedback.trim() || undefined,
        learnerFeedback: Object.entries(personal)
          .filter(([, text]) => text.trim())
          .map(([learnerId, text]) => ({ learnerId, message: text.trim() })),
      });
      await onSaved();
      setMessage(decision === "accepted" ? "Scored and accepted." : "Scores saved and changes requested.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the assessment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold text-fg">Score with “{rubric.name}”</h4>
        <p className="text-sm font-semibold text-accent">{total} / {max}</p>
      </div>
      <div className="grid gap-3">
        {rubric.criteria.map((c) => (
          <div key={c.id} className="rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={`pts-${c.id}`} className="text-sm font-semibold text-fg">{c.title}</label>
              <span className="flex items-center gap-2 text-sm text-muted">
                <input
                  id={`pts-${c.id}`}
                  type="number"
                  min={0}
                  max={c.maxPoints}
                  required
                  value={points[c.id] ?? ""}
                  onChange={(e) => setPoints({ ...points, [c.id]: e.target.value })}
                  className="w-20 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-fg"
                />
                / {c.maxPoints}
              </span>
            </div>
            <input
              aria-label={`Comment on ${c.title}`}
              placeholder="Comment (optional)"
              maxLength={1000}
              value={comments[c.id] ?? ""}
              onChange={(e) => setComments({ ...comments, [c.id]: e.target.value })}
              className={`${field} mt-2 w-full text-sm`}
            />
          </div>
        ))}
      </div>
      <label className="grid gap-1 text-sm font-semibold text-fg">
        Outcome
        <select required value={decision} onChange={(e) => setDecision(e.target.value as "" | "changes_requested" | "accepted")} className={field}>
          <option value="">Choose an outcome</option>
          <option value="changes_requested">Request changes</option>
          <option value="accepted">Accept (locks the deliverable)</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-fg">
        Feedback for the whole group {decision === "changes_requested" ? "(required)" : "(optional)"}
        <textarea required={decision === "changes_requested"} maxLength={5000} rows={3} value={groupFeedback} onChange={(e) => setGroupFeedback(e.target.value)} className={field} />
      </label>
      {context.learners.length > 0 && (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-fg">Private feedback for individual learners (optional)</legend>
          {context.learners.map((l) => (
            <label key={l.userId} className="grid gap-1 text-sm text-muted">
              {l.fullName}
              <textarea maxLength={3000} rows={2} value={personal[l.userId] ?? ""} onChange={(e) => setPersonal({ ...personal, [l.userId]: e.target.value })} className={`${field} text-fg`} />
            </label>
          ))}
        </fieldset>
      )}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      <button disabled={saving || !decision} className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">
        {saving ? "Saving…" : "Save scores and review"}
      </button>
    </form>
  );
}
