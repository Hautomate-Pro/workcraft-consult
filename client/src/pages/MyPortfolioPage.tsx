import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import { PortfolioView } from "../components/PortfolioView";
import {
  fetchMyPortfolio,
  regeneratePortfolioKey,
  saveMyPortfolioEntry,
  saveMyPortfolioProfile,
  saveMyPortfolioVisibility,
  type OwnPortfolio,
  type PortfolioVisibility,
  type PortfolioWorkItem,
  type PublicPortfolio,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle } from "../lib/useDocumentTitle";

const box = "rounded-2xl border border-line bg-surface p-5 sm:p-6";
const input = "w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-fg";
const primary = "min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg hover:brightness-105 disabled:opacity-60";
const tags = (value: string) => value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

const OPTIONS: Array<{ value: PortfolioVisibility; title: string; help: string }> = [
  { value: "private", title: "Private", help: "Only you can see it. This is where every portfolio starts." },
  { value: "unlisted", title: "Anyone with my private link", help: "Not searchable. Only people you send the link to can open it." },
  { value: "public", title: "Public", help: "Anyone with your portfolio address can see it." },
];

function WorkCard({ item, onSaved }: { item: PortfolioWorkItem; onSaved: () => Promise<void> }) {
  const [include, setInclude] = useState(item.entry?.isPublic ?? false);
  const [reflection, setReflection] = useState(item.entry?.reflection ?? "");
  const [evidence, setEvidence] = useState(item.entry?.evidenceUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reflection.trim()) {
      setMessage({ tone: "bad", text: "Write a short reflection on what you contributed and learned." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveMyPortfolioEntry(item.kind, item.id, {
        reflection: reflection.trim(),
        evidenceUrl: evidence.trim() || undefined,
        isPublic: include,
      });
      await onSaved();
      setMessage({ tone: "ok", text: include ? "Saved. This work is on your portfolio." : "Saved. This work is hidden." });
    } catch (reason) {
      setMessage({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-line bg-surface-2 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">
        {item.kind === "group" ? `Team project${item.groupName ? ` · ${item.groupName}` : ""}` : "Individual project"}
      </p>
      <p className="mt-1 font-semibold text-fg">{item.title}</p>
      <p className="mt-1 text-sm text-muted">{item.summary}</p>
      <form onSubmit={save} className="mt-3 grid gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-fg">
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} className="h-4 w-4" />
          Show this on my portfolio
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          What I contributed and learned
          <textarea rows={3} maxLength={5000} value={reflection} onChange={(e) => setReflection(e.target.value)} className={input} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Extra evidence link (optional)
          <input type="url" placeholder="https://" value={evidence} onChange={(e) => setEvidence(e.target.value)} className={input} />
        </label>
        {item.kind === "group" && (
          <p className="text-xs text-muted">Only the project name, summary and link are shown, never scores or feedback. Describe your own part in the reflection.</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} className={primary}>{busy ? "Saving…" : "Save"}</button>
          {message && <span role={message.tone === "bad" ? "alert" : "status"} className={`text-sm ${message.tone === "bad" ? "text-bad" : "text-ok"}`}>{message.text}</span>}
        </div>
      </form>
    </li>
  );
}

export function MyPortfolioPage() {
  useDocumentTitle("My portfolio");
  const { user } = useAuth();
  const [portfolio, setPortfolio] = useState<OwnPortfolio | null>(null);
  const [work, setWork] = useState<PortfolioWorkItem[]>([]);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [skills, setSkills] = useState("");
  const [tools, setTools] = useState("");
  const [profileMsg, setProfileMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [visibility, setVisibility] = useState<PortfolioVisibility>("private");
  const [slug, setSlug] = useState("");
  const [visMsg, setVisMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((p: OwnPortfolio, resetForms: boolean) => {
    setPortfolio(p);
    if (resetForms) {
      setHeadline(p.headline ?? "");
      setSummary(p.summary ?? "");
      setSkills(p.skills.join(", "));
      setTools(p.tools.join(", "));
      setVisibility(p.visibility);
      setSlug(p.slug);
    }
  }, []);

  const load = useCallback(
    async (resetForms: boolean) => {
      try {
        const result = await fetchMyPortfolio();
        setWork(result.work);
        apply(result.portfolio, resetForms);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load your portfolio.");
      }
    },
    [apply]
  );
  useEffect(() => void load(true), [load]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = portfolio
    ? `${origin}/portfolio/${portfolio.slug}${portfolio.visibility === "unlisted" ? `?key=${portfolio.shareKey}` : ""}`
    : "";

  const previewData: PublicPortfolio | null = useMemo(
    () =>
      portfolio && {
        slug: portfolio.slug,
        learnerName: user?.fullName ?? "",
        headline: portfolio.headline,
        summary: portfolio.summary,
        skills: portfolio.skills,
        tools: portfolio.tools,
        entries: work
          .filter((w) => w.entry?.isPublic)
          .map((w) => ({
            kind: w.kind,
            title: w.title,
            summary: w.summary,
            projectUrl: w.url,
            reflection: w.entry?.reflection ?? "",
            evidenceUrl: w.entry?.evidenceUrl ?? null,
            approvedAt: w.approvedAt,
            groupName: w.groupName,
          })),
      },
    [portfolio, work, user?.fullName]
  );

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProfileMsg(null);
    try {
      apply(await saveMyPortfolioProfile({ headline: headline.trim(), summary: summary.trim(), skills: tags(skills), tools: tags(tools) }), true);
      setProfileMsg({ tone: "ok", text: "Profile saved." });
    } catch (reason) {
      setProfileMsg({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  async function saveVisibility(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setVisMsg(null);
    try {
      apply(await saveMyPortfolioVisibility({ visibility, slug: slug.trim().toLowerCase() }), true);
      setVisMsg({ tone: "ok", text: "Saved." });
    } catch (reason) {
      setVisMsg({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  async function newKey() {
    if (!window.confirm("Create a new private link? The old link will stop working straight away.")) return;
    setBusy(true);
    try {
      apply(await regeneratePortfolioKey(), false);
      setVisMsg({ tone: "ok", text: "New private link created. The old one no longer works." });
    } catch (reason) {
      setVisMsg({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not create a new link." });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setVisMsg({ tone: "bad", text: "Could not copy automatically. Select the link and copy it." });
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title="My portfolio"
        description="Show approved work, your skills and what you learned. It stays private until you choose to share it."
      />
      <section className="bg-bg py-12 sm:py-16">
        <Container className="max-w-4xl">
          {error && <p role="alert" className="mb-6 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">{error}</p>}
          {!portfolio && !error && <p role="status" className="text-sm text-muted">Loading…</p>}
          {portfolio && (
            <div className="space-y-6">
              <div className={`${box} flex flex-wrap items-center justify-between gap-3`}>
                <p className="text-sm text-fg">
                  Status: <strong className="capitalize">{portfolio.visibility === "unlisted" ? "Private link" : portfolio.visibility}</strong>
                  {portfolio.visibility === "private" && " · only you can see it"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setPreview((v) => !v)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2">
                    {preview ? "Back to editing" : "Preview"}
                  </button>
                  <a href="/api/portfolio/mine/export" className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2">
                    Download my data
                  </a>
                </div>
              </div>

              {preview && previewData ? (
                <div>
                  <p className="mb-3 text-sm text-muted">This is how visitors will see your portfolio when it is shared.</p>
                  <PortfolioView portfolio={previewData} />
                </div>
              ) : (
                <>
                  <form onSubmit={saveProfile} className={`${box} grid gap-3`}>
                    <h2 className="font-display text-lg font-bold text-fg">Profile</h2>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Headline
                      <input maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Project coordinator, PMP candidate" className={input} />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Professional summary
                      <textarea rows={4} maxLength={1500} value={summary} onChange={(e) => setSummary(e.target.value)} className={input} />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Skills (separate with commas)
                      <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Risk management, Stakeholder communication" className={input} />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Tools (separate with commas)
                      <input value={tools} onChange={(e) => setTools(e.target.value)} placeholder="MS Project, Jira, Excel" className={input} />
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <button disabled={busy} className={primary}>Save profile</button>
                      {profileMsg && <span role={profileMsg.tone === "bad" ? "alert" : "status"} className={`text-sm ${profileMsg.tone === "bad" ? "text-bad" : "text-ok"}`}>{profileMsg.text}</span>}
                    </div>
                  </form>

                  <form onSubmit={saveVisibility} className={`${box} grid gap-4`}>
                    <h2 className="font-display text-lg font-bold text-fg">Who can see it</h2>
                    <fieldset className="grid gap-2">
                      <legend className="sr-only">Visibility</legend>
                      {OPTIONS.map((o) => (
                        <label key={o.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${visibility === o.value ? "border-brand bg-surface-2" : "border-line"}`}>
                          <input type="radio" name="visibility" value={o.value} checked={visibility === o.value} onChange={() => setVisibility(o.value)} className="mt-1" />
                          <span>
                            <span className="block text-sm font-semibold text-fg">{o.title}</span>
                            <span className="block text-xs text-muted">{o.help}</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                    <label className="grid gap-1 text-sm font-semibold text-fg">
                      Your address
                      <span className="flex items-center gap-2 text-sm font-normal text-muted">
                        <span className="shrink-0">{origin.replace(/^https?:\/\//, "")}/portfolio/</span>
                        <input value={slug} onChange={(e) => setSlug(e.target.value)} minLength={3} maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lowercase letters, numbers and single hyphens" className={`${input} min-w-0`} />
                      </span>
                    </label>
                    <p className="text-xs text-muted">
                      When shared, visitors see your name, headline, summary, skills, tools and the work you tick below, with your reflections.
                      Your email address, scores and feedback are never shown.
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <button disabled={busy} className={primary}>Save sharing settings</button>
                      {visMsg && <span role={visMsg.tone === "bad" ? "alert" : "status"} className={`text-sm ${visMsg.tone === "bad" ? "text-bad" : "text-ok"}`}>{visMsg.text}</span>}
                    </div>
                    {portfolio.visibility !== "private" && (
                      <div className="rounded-lg bg-surface-2 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Your link</p>
                        <p className="mt-1 break-all text-sm text-fg">{link}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" onClick={() => void copy()} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface">{copied ? "Copied" : "Copy link"}</button>
                          {portfolio.visibility === "unlisted" && (
                            <button type="button" disabled={busy} onClick={() => void newKey()} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface disabled:opacity-60">Create a new private link</button>
                          )}
                        </div>
                      </div>
                    )}
                  </form>

                  <section className={box}>
                    <h2 className="font-display text-lg font-bold text-fg">Your work</h2>
                    <p className="mt-2 text-sm text-muted">
                      Only work that has been approved or accepted can be added. Tick what you want to show and describe your part.
                    </p>
                    {work.length === 0 ? (
                      <p className="mt-4 text-sm text-muted">Nothing is ready yet. Approved projects and accepted team deliverables will appear here.</p>
                    ) : (
                      <ul className="mt-4 space-y-4">
                        {work.map((item) => <WorkCard key={`${item.kind}-${item.id}`} item={item} onSaved={() => load(false)} />)}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
