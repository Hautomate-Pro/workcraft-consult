import { useMemo, useState, type FormEvent } from "react";
import { bulkInviteLearners, type BulkInvitationRow, type LearningSetup } from "../lib/api";

const BATCH = 20;
const EMAIL = /[^\s,;<>"'()[\]]+@[^\s,;<>"'()[\]]+\.[^\s,;<>"'()[\]]+/g;

type Props = {
  cohorts: LearningSetup["cohorts"];
  onDone: () => Promise<void> | void;
};

export function BulkInvitePanel({ cohorts, onDone }: Props) {
  const [cohortId, setCohortId] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<BulkInvitationRow[] | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Works with one address per line, a comma or semicolon list, or a pasted spreadsheet column.
  const emails = useMemo(() => [...new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase()))], [text]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResults(null);
    setCopied(false);
    setBusy(true);
    const all: BulkInvitationRow[] = [];
    try {
      for (let i = 0; i < emails.length; i += BATCH) {
        setProgress(`Sending ${Math.min(i + BATCH, emails.length)} of ${emails.length}…`);
        all.push(...(await bulkInviteLearners(cohortId, emails.slice(i, i + BATCH))));
        setResults([...all]);
      }
      setText("");
    } catch (reason) {
      setError(
        `${reason instanceof Error ? reason.message : "The import stopped."} ${all.length} of ${emails.length} were processed before it stopped. Check the results below, then try the rest again.`
      );
    } finally {
      setBusy(false);
      setProgress("");
      await onDone();
    }
  }

  const count = (status: BulkInvitationRow["status"]) => (results ?? []).filter((r) => r.status === status).length;
  const unsent = (results ?? []).filter((r) => r.status === "invited" && r.token);

  async function copyLinks() {
    const lines = unsent.map((r) => `${r.email}\t${window.location.origin}/register?invite=${encodeURIComponent(r.token ?? "")}`);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
    } catch {
      setError("Could not copy automatically. Select the links below and copy them.");
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-lg font-bold text-fg">Invite many learners</h2>
      <p className="mt-2 text-sm text-muted">
        Paste email addresses, one per line, comma-separated, or a column copied from a spreadsheet. Each person gets their own
        invitation. People who already have an account or a live invitation are skipped, never re-sent.
      </p>
      <form onSubmit={submit} className="mt-4 grid gap-3">
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Priced cohort
          <select required value={cohortId} onChange={(e) => setCohortId(e.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
            <option value="">Select a cohort</option>
            {cohorts.map((c) => <option key={c.id} value={c.id}>{c.courseTitle} · {c.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Email addresses
          <textarea
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"ada@example.com\ntunde@example.com"}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-sm"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy || !cohortId || emails.length === 0} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-50">
            {busy ? progress || "Sending…" : `Send ${emails.length || ""} invitation${emails.length === 1 ? "" : "s"}`}
          </button>
          <span className="text-xs text-muted">{emails.length} unique address{emails.length === 1 ? "" : "es"} found</span>
        </div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      {results && (
        <div className="mt-5" role="status">
          <p className="text-sm font-semibold text-fg">
            {count("invited")} invited · {count("skipped")} skipped · {count("invalid")} invalid · {count("failed")} failed
          </p>
          {unsent.length > 0 && (
            <div className="mt-3 rounded-lg border border-line bg-surface-2 p-3 text-sm">
              <p className="text-fg">
                {unsent.length} invitation{unsent.length === 1 ? " was" : "s were"} created but not emailed (email delivery is
                off or failed). Copy the links and send them yourself.
              </p>
              <button type="button" onClick={() => void copyLinks()} className="mt-2 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface">
                {copied ? "Copied" : "Copy email and link list"}
              </button>
            </div>
          )}
          {results.some((r) => r.status !== "invited") && (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
              {results.filter((r) => r.status !== "invited").map((r, i) => (
                <li key={`${r.email}-${i}`} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span className="text-fg">{r.email}</span>
                  <span className={r.status === "failed" || r.status === "invalid" ? "text-bad" : "text-muted"}>{r.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
