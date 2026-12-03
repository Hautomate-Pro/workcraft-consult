import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { fetchPublicPortfolio, type PublicPortfolio } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}

export function PortfolioPage() {
  const { learnerId = "" } = useParams();
  const [portfolio, setPortfolio] = useState<PublicPortfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useDocumentTitle(portfolio ? `${portfolio.learnerName}'s portfolio` : "Learner portfolio");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setPortfolio(null);
    fetchPublicPortfolio(learnerId)
      .then((data) => {
        if (active) setPortfolio(data);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "This portfolio is not available.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [learnerId]);

  return (
    <>
      <PageHero
        eyebrow="Learner portfolio"
        title={portfolio?.learnerName ?? "Project portfolio"}
        description="A selection of approved project work and reflections shared by the learner."
      />
      <section className="bg-bg py-10 sm:py-14">
        <Container className="max-w-4xl">
          {loading ? (
            <p role="status" className="py-16 text-center text-sm text-muted">Loading portfolio…</p>
          ) : error ? (
            <p role="alert" className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
              {error}
            </p>
          ) : portfolio?.entries.length ? (
            <div className="space-y-5">
              {portfolio.entries.map((entry, index) => (
                <article key={`${entry.title}-${index}`} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-fg">{entry.title}</h2>
                      {entry.approvedAt && (
                        <p className="mt-1 text-xs text-muted">
                          Approved {formatDate(entry.approvedAt)}
                        </p>
                      )}
                    </div>
                    <a
                      href={entry.projectUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 py-2 text-sm font-bold text-fg transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      View project
                    </a>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-muted">{entry.summary}</p>
                  <section className="mt-5 border-t border-line pt-4">
                    <h3 className="text-sm font-bold text-fg">Learner reflection</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{entry.reflection}</p>
                  </section>
                  {entry.evidenceUrl && (
                    <a
                      href={entry.evidenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-flex text-sm font-semibold text-accent underline-offset-4 hover:underline"
                    >
                      View supporting evidence
                    </a>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
              This learner has not shared any approved portfolio entries.
            </p>
          )}
        </Container>
      </section>
    </>
  );
}
