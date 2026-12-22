import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteClassGroup,
  deleteProjectGroup,
  fetchLearningSetup,
  moveMembership,
  revokeMembership,
  updateClassGroup,
  updateCohortDetails,
  updateCourse,
  updateProjectGroup,
  type LearningSetup,
} from "../lib/api";

const box = "rounded-2xl border border-line bg-surface p-5 sm:p-6";
const input = "rounded-lg border border-line bg-surface-2 px-3 py-2";
const smallBtn = "rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-2 disabled:opacity-50";

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type Setup = LearningSetup;

export function ManageCohortsPanel() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [cohortId, setCohortId] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await fetchLearningSetup();
      setSetup(next);
      setCohortId((current) => current || next.cohorts[0]?.id || "");
    } catch (reason) {
      setMessage({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not load cohorts." });
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await load();
      setMessage({ tone: "ok", text: success });
    } catch (reason) {
      setMessage({ tone: "bad", text: reason instanceof Error ? reason.message : "That did not work." });
    } finally {
      setBusy(false);
    }
  }

  const cohort = setup?.cohorts.find((c) => c.id === cohortId);
  const course = setup?.courses.find((c) => c.id === cohort?.courseId);
  const classGroups = useMemo(() => (setup?.classGroups ?? []).filter((g) => g.cohortId === cohortId), [setup, cohortId]);
  const projectGroups = useMemo(() => (setup?.projectGroups ?? []).filter((g) => g.cohortId === cohortId), [setup, cohortId]);
  const roster = useMemo(
    () => (setup?.memberships ?? []).filter((m) => m.cohortId === cohortId && !m.endAt),
    [setup, cohortId]
  );
  const groupName = (m: Setup["memberships"][number]) =>
    m.projectGroupId
      ? projectGroups.find((g) => g.id === m.projectGroupId)?.name ?? "Project group"
      : classGroups.find((g) => g.id === m.classGroupId)?.name ?? "Class group";

  if (!setup) return <p role="status" className="text-sm text-muted">{message?.text ?? "Loading…"}</p>;
  if (!cohort) return <p className="text-sm text-muted">Create a cohort first (Cohorts &amp; groups tab).</p>;

  return (
    <div className="space-y-6">
      <div className={`${box} flex flex-wrap items-end justify-between gap-4`}>
        <label className="grid gap-1 text-sm font-semibold text-fg">
          Cohort
          <select value={cohortId} onChange={(e) => setCohortId(e.target.value)} className={input}>
            {setup.cohorts.map((c) => <option key={c.id} value={c.id}>{c.courseTitle} · {c.name}</option>)}
          </select>
        </label>
        {message && (
          <p role={message.tone === "bad" ? "alert" : "status"} className={`text-sm ${message.tone === "bad" ? "text-bad" : "text-ok"}`}>
            {message.text}
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {course && (
          <form
            key={course.id + course.title}
            className={`${box} grid gap-3`}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(() => updateCourse(course.id, { title: String(data.get("title")).trim(), description: String(data.get("description")).trim() || undefined }), "Course saved.");
            }}
          >
            <h2 className="font-display text-lg font-bold text-fg">Course</h2>
            <label className="grid gap-1 text-sm font-semibold text-fg">Title
              <input name="title" required minLength={2} maxLength={160} defaultValue={course.title} className={input} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-fg">Description
              <textarea name="description" rows={3} maxLength={2000} defaultValue={course.description ?? ""} className={input} />
            </label>
            <button disabled={busy} className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Save course</button>
          </form>
        )}

        <form
          key={cohort.id + cohort.name + cohort.startDate + cohort.endDate + cohort.timezone}
          className={`${box} grid gap-3`}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void run(
              () =>
                updateCohortDetails(cohort.id, {
                  name: String(data.get("name")).trim(),
                  startDate: new Date(String(data.get("start"))).toISOString(),
                  endDate: new Date(String(data.get("end"))).toISOString(),
                  timezone: String(data.get("timezone")).trim(),
                }),
              "Cohort saved."
            );
          }}
        >
          <h2 className="font-display text-lg font-bold text-fg">Cohort details</h2>
          <label className="grid gap-1 text-sm font-semibold text-fg">Name
            <input name="name" required minLength={2} maxLength={160} defaultValue={cohort.name} className={input} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-fg">Starts
              <input name="start" type="datetime-local" required defaultValue={toLocalInput(cohort.startDate)} className={input} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-fg">Ends
              <input name="end" type="datetime-local" required defaultValue={toLocalInput(cohort.endDate)} className={input} />
            </label>
          </div>
          <label className="grid gap-1 text-sm font-semibold text-fg">Timezone
            <input name="timezone" required maxLength={80} defaultValue={cohort.timezone} className={input} />
          </label>
          <button disabled={busy} className="min-h-10 justify-self-start rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">Save cohort</button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={box}>
          <h2 className="font-display text-lg font-bold text-fg">Class groups</h2>
          {classGroups.length === 0 && <p className="mt-3 text-sm text-muted">None yet.</p>}
          <ul className="mt-3 space-y-3">
            {classGroups.map((g) => (
              <li key={g.id + g.name}>
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(() => updateClassGroup(g.id, String(new FormData(event.currentTarget).get("name")).trim()), "Class group saved.");
                  }}
                >
                  <input name="name" required minLength={2} maxLength={120} defaultValue={g.name} aria-label="Class group name" className={`${input} min-w-0 flex-1`} />
                  <button disabled={busy} className={smallBtn}>Save</button>
                  <button
                    type="button"
                    disabled={busy}
                    className={`${smallBtn} text-bad`}
                    onClick={() => {
                      if (window.confirm(`Delete the class group "${g.name}"? This only works when it is completely empty.`)) void run(() => deleteClassGroup(g.id), "Class group deleted.");
                    }}
                  >
                    Delete
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        <section className={box}>
          <h2 className="font-display text-lg font-bold text-fg">Project groups</h2>
          {projectGroups.length === 0 && <p className="mt-3 text-sm text-muted">None yet.</p>}
          <ul className="mt-3 space-y-4">
            {projectGroups.map((g) => (
              <li key={g.id + g.name + (g.brief ?? "")}>
                <form
                  className="grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    void run(() => updateProjectGroup(g.id, { name: String(data.get("name")).trim(), brief: String(data.get("brief")).trim() || undefined }), "Project group saved.");
                  }}
                >
                  <input name="name" required minLength={2} maxLength={120} defaultValue={g.name} aria-label="Project group name" className={input} />
                  <textarea name="brief" rows={2} maxLength={4000} defaultValue={g.brief ?? ""} placeholder="Project brief" aria-label="Project brief" className={input} />
                  <div className="flex gap-2">
                    <button disabled={busy} className={smallBtn}>Save</button>
                    <button
                      type="button"
                      disabled={busy}
                      className={`${smallBtn} text-bad`}
                      onClick={() => {
                        if (window.confirm(`Delete the project group "${g.name}"? This only works when it is completely empty.`)) void run(() => deleteProjectGroup(g.id), "Project group deleted.");
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={box}>
        <h2 className="font-display text-lg font-bold text-fg">Roster ({roster.length})</h2>
        <p className="mt-2 text-sm text-muted">Everyone currently assigned in this cohort. Move people between project groups or remove an assignment.</p>
        {roster.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No one is assigned yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[42rem] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted">
                  <th className="pb-2 pr-3 font-semibold">Name</th>
                  <th className="pb-2 pr-3 font-semibold">Role</th>
                  <th className="pb-2 pr-3 font-semibold">Group</th>
                  <th className="pb-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {roster.map((m) => (
                  <tr key={m.id} className="align-top">
                    <td className="py-2 pr-3 text-fg">{m.fullName}<span className="block text-xs text-muted">{m.email}</span></td>
                    <td className="py-2 pr-3 capitalize text-fg">{m.membershipRole}</td>
                    <td className="py-2 pr-3 text-fg">{groupName(m)}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {m.projectGroupId && projectGroups.length > 1 && (
                          <select
                            aria-label={`Move ${m.fullName} to another project group`}
                            value=""
                            disabled={busy}
                            onChange={(event) => {
                              const target = projectGroups.find((g) => g.id === event.target.value);
                              if (!target) return;
                              const reason = window.prompt(`Reason for moving ${m.fullName} to ${target.name}?`);
                              if (reason && reason.trim().length >= 3) void run(() => moveMembership(m.id, { projectGroupId: target.id, reason: reason.trim() }), `${m.fullName} moved to ${target.name}.`);
                            }}
                            className="rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-xs"
                          >
                            <option value="">Move to…</option>
                            {projectGroups.filter((g) => g.id !== m.projectGroupId).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          className={`${smallBtn} text-bad`}
                          onClick={() => {
                            const reason = window.prompt(`Reason for removing ${m.fullName} from ${groupName(m)}?`);
                            if (reason && reason.trim().length >= 3) void run(() => revokeMembership(m.id, reason.trim()), "Assignment removed.");
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
