import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Container } from "../components/Container";
import { PortfolioView } from "../components/PortfolioView";
import { fetchPublicPortfolio, type PublicPortfolio } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function PortfolioPage() {
  const { ref = "" } = useParams();
  const [params] = useSearchParams();
  const key = params.get("key") ?? undefined;
  const [portfolio, setPortfolio] = useState<PublicPortfolio | null>(null);
  const [missing, setMissing] = useState(false);
  useDocumentTitle(portfolio ? `${portfolio.learnerName} · Portfolio` : "Portfolio");

  // Links that need a key are private-by-link: keep them out of search engines.
  useEffect(() => {
    if (!key) return;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => void document.head.removeChild(meta);
  }, [key]);

  useEffect(() => {
    setPortfolio(null);
    setMissing(false);
    fetchPublicPortfolio(ref, key)
      .then(setPortfolio)
      .catch(() => setMissing(true));
  }, [ref, key]);

  return (
    <section className="bg-bg py-12 sm:py-16">
      <Container className="max-w-3xl">
        {missing && (
          <div className="rounded-2xl border border-line bg-surface p-8 text-center">
            <p className="font-semibold text-fg">This portfolio is not available.</p>
            <p className="mt-2 text-sm text-muted">It may be private, or the link may have changed.</p>
            <Link to="/" className="mt-4 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline">Back to Workcraft Consult</Link>
          </div>
        )}
        {!portfolio && !missing && <p role="status" className="text-sm text-muted">Loading…</p>}
        {portfolio && <PortfolioView portfolio={portfolio} />}
        {portfolio && (
          <p className="mt-10 text-center text-xs text-muted">
            Work shown here was reviewed and approved through Workcraft Consult&apos;s programme.
          </p>
        )}
      </Container>
    </section>
  );
}
