import { useCallback, useEffect, useState } from "react";
import { fetchAuditEvents, type AuditEvent } from "../lib/api";

const PAGE = 50;
const TYPES = [
  ["", "All activity"],
  ["user", "Accounts"],
  ["membership", "Assignments"],
  ["course", "Courses"],
  ["cohort", "Cohorts"],
  ["class_group", "Class groups"],
  ["project_group", "Project groups"],
  ["rubric", "Rubrics"],
  ["group_deliverable", "Assessments"],
  ["learning_resource", "Resources"],
] as const;

const label = (action: string) => action.replace(/[._]/g, " ");
const when = (value: string) => new Date(value).toLocaleString();

export function AuditLogPanel() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(
    async (append: boolean, before?: string) => {
      setLoading(true);
      setError("");
      try {
        const rows = await fetchAuditEvents({ before, entityType: entityType || undefined, action: action.trim() || undefined, limit: PAGE });
        setEvents((current) => (append ? [...current, ...rows] : rows));
        setDone(rows.length < PAGE);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load the audit log.");
      } finally {
        setLoading(false);
      }
    },
    [entityType, action]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(false), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-lg font-bold text-fg">Audit log</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        A record of who did what, to whom and when, including account decisions, assignments, edits and scores.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Area
          <select value={entityType} onChange={(e) => setEntityType(e.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
            {TYPES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Action starts with
          <input
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. membership."
            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
          />
        </label>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-bad">{error}</p>}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted">
              <th className="pb-2 pr-3 font-semibold">When</th>
              <th className="pb-2 pr-3 font-semibold">Who</th>
              <th className="pb-2 pr-3 font-semibold">What</th>
              <th className="pb-2 font-semibold">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {events.map((event) => (
              <tr key={event.id} className="align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-muted">{when(event.createdAt)}</td>
                <td className="py-2 pr-3 text-fg">
                  {event.actorName ?? "System"}
                  {event.actorEmail && <span className="block text-xs text-muted">{event.actorEmail}</span>}
                </td>
                <td className="py-2 pr-3 text-fg">
                  <span className="font-semibold capitalize">{label(event.action)}</span>
                  <span className="block text-xs text-muted">{label(event.entityType)}</span>
                  {event.metadata && (
                    <>
                      <button
                        type="button"
                        onClick={() => setOpen(open === event.id ? null : event.id)}
                        className="text-xs font-semibold text-accent underline-offset-4 hover:underline"
                      >
                        {open === event.id ? "Hide details" : "Details"}
                      </button>
                      {open === event.id && (
                        <pre className="mt-1 max-w-xs overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 p-2 text-xs text-muted">
                          {JSON.stringify(event.metadata, null, 2)}
                        </pre>
                      )}
                    </>
                  )}
                </td>
                <td className="py-2 text-muted">{event.reason ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && events.length === 0 && <p className="py-6 text-center text-sm text-muted">No matching activity.</p>}
      </div>
      {!done && events.length > 0 && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(true, events[events.length - 1]?.createdAt)}
          className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2 disabled:opacity-60"
        >
          {loading ? "Loading…" : "Load older activity"}
        </button>
      )}
    </section>
  );
}
