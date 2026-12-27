import type { PublicPortfolio } from "../lib/api";

const when = (value: string | null) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short" });
};
const safe = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

export function PortfolioView({ portfolio }: { portfolio: PublicPortfolio }) {
  return (
    <div>
      <header className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <h1 className="font-display text-3xl font-bold text-fg">{portfolio.learnerName}</h1>
        {portfolio.headline && <p className="mt-1 text-lg text-accent">{portfolio.headline}</p>}
        {portfolio.summary && <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-fg">{portfolio.summary}</p>}
        {(portfolio.skills.length > 0 || portfolio.tools.length > 0) && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {portfolio.skills.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Skills</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {portfolio.skills.map((s) => <li key={s} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs text-fg">{s}</li>)}
                </ul>
              </div>
            )}
            {portfolio.tools.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Tools</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {portfolio.tools.map((t) => <li key={t} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs text-fg">{t}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </header>

      <h2 className="mt-8 font-display text-xl font-bold text-fg">Selected work</h2>
      {portfolio.entries.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No work has been added yet.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {portfolio.entries.map((entry, index) => {
            const project = safe(entry.projectUrl);
            const evidence = safe(entry.evidenceUrl);
            return (
              <article key={`${entry.title}-${index}`} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                  {entry.kind === "group" ? `Team project${entry.groupName ? ` · ${entry.groupName}` : ""}` : "Individual project"}
                  {when(entry.approvedAt) && ` · ${when(entry.approvedAt)}`}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-fg">{entry.title}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{entry.summary}</p>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted">What I contributed and learned</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-fg">{entry.reflection}</p>
                <div className="mt-4 flex flex-wrap gap-4 text-sm">
                  {project && <a href={project} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline-offset-4 hover:underline">View project</a>}
                  {evidence && <a href={evidence} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline-offset-4 hover:underline">View evidence</a>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
