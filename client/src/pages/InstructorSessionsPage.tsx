import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import {
  createClassSession,
  fetchLearningWorkspace,
  updateClassSessionAttendance,
  type LearningWorkspace,
} from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type AttendanceStatus = "present" | "absent" | "excused";

function parseAttendanceStatus(value: string): AttendanceStatus | null {
  if (value === "present" || value === "absent" || value === "excused") {
    return value;
  }
  return null;
}

function toLocalDateTimeValue(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function formatSessionDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function InstructorSessionsPage() {
  useDocumentTitle("Class sessions and attendance");
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSession, setSavingSession] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [classGroupId, setClassGroupId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [endsAt, setEndsAt] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() + 2 * 60 * 60 * 1000))
  );
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");

  async function reloadWorkspace() {
    setWorkspace(await fetchLearningWorkspace());
  }

  useEffect(() => {
    let active = true;
    fetchLearningWorkspace()
      .then((data) => {
        if (active) setWorkspace(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load class sessions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const assignedGroups = useMemo(() => {
    const groups = new Map<string, { id: string; cohortId: string; label: string }>();
    for (const course of workspace?.courses ?? []) {
      if (
        course.classGroupId &&
        course.cohortId &&
        (course.membershipRole === "trainer" || course.membershipRole === "assessor") &&
        !groups.has(course.classGroupId)
      ) {
        groups.set(course.classGroupId, {
          id: course.classGroupId,
          cohortId: course.cohortId,
          label: `${course.courseTitle} · ${course.cohortName} · ${course.classGroupName ?? "Class group"}`,
        });
      }
    }
    return [...groups.values()];
  }, [workspace]);

  async function submitSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const group = assignedGroups.find((item) => item.id === classGroupId);
    if (!group) {
      setError("Choose one of your assigned class groups.");
      return;
    }
    const startDate = new Date(startsAt);
    const endDate = new Date(endsAt);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      setError("The session end time must be after its start time.");
      return;
    }
    setSavingSession(true);
    setError("");
    setMessage("");
    try {
      await createClassSession({
        cohortId: group.cohortId,
        classGroupId: group.id,
        title: title.trim(),
        description: description.trim() || undefined,
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        meetingUrl: meetingUrl.trim() || undefined,
        location: location.trim() || undefined,
      });
      await reloadWorkspace();
      setTitle("");
      setDescription("");
      setMeetingUrl("");
      setLocation("");
      setMessage("Class session scheduled.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule this class session.");
    } finally {
      setSavingSession(false);
    }
  }

  async function setAttendance(
    sessionId: string,
    learnerId: string,
    status: AttendanceStatus | null
  ) {
    const key = `${sessionId}:${learnerId}`;
    setSavingAttendance(key);
    setError("");
    setMessage("");
    try {
      await updateClassSessionAttendance(sessionId, learnerId, status);
      await reloadWorkspace();
      setMessage("Attendance updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update attendance.");
    } finally {
      setSavingAttendance("");
    }
  }

  const sessions = workspace?.classSessions ?? [];

  return (
    <>
      <PageHero
        eyebrow="Instructor workspace"
        title="Class sessions & attendance"
        description="Schedule class meetings for your assigned groups and record each learner’s attendance."
      />
      <section className="bg-bg py-10 sm:py-14">
        <Container className="max-w-5xl">
          {error && (
            <p role="alert" className="mb-5 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="mb-5 rounded-lg border border-ok/30 bg-surface p-3 text-sm text-ok">
              {message}
            </p>
          )}
          {loading ? (
            <p role="status" className="py-16 text-center text-sm text-muted">Loading class sessions…</p>
          ) : (
            <div className="space-y-6">
              <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <h2 className="font-display text-lg font-bold text-fg">Schedule a class session</h2>
                {assignedGroups.length === 0 ? (
                  <p className="mt-3 text-sm leading-6 text-muted">
                    No class groups are assigned to your instructor account yet. Ask an admin to assign you as a trainer or assessor.
                  </p>
                ) : (
                  <form onSubmit={submitSession} className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                      Assigned class group
                      <select
                        required
                        value={classGroupId}
                        onChange={(event) => setClassGroupId(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      >
                        <option value="">Select a group</option>
                        {assignedGroups.map((group) => (
                          <option key={group.id} value={group.id}>{group.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                      Session title
                      <input
                        required
                        minLength={2}
                        maxLength={200}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">
                      Starts
                      <input
                        type="datetime-local"
                        required
                        value={startsAt}
                        onChange={(event) => setStartsAt(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">
                      Ends
                      <input
                        type="datetime-local"
                        required
                        value={endsAt}
                        onChange={(event) => setEndsAt(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">
                      Meeting link (optional)
                      <input
                        type="url"
                        maxLength={2048}
                        value={meetingUrl}
                        onChange={(event) => setMeetingUrl(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">
                      Location (optional)
                      <input
                        maxLength={300}
                        value={location}
                        onChange={(event) => setLocation(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <p className="text-xs text-muted sm:col-span-2">
                      Provide at least a meeting link or location so learners know how to join.
                    </p>
                    <label className="grid gap-1 text-sm font-semibold text-fg sm:col-span-2">
                      Session details (optional)
                      <textarea
                        maxLength={2000}
                        rows={3}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                      />
                    </label>
                    <button
                      disabled={savingSession}
                      className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60 sm:col-span-2"
                    >
                      {savingSession ? "Scheduling…" : "Schedule session"}
                    </button>
                    <p className="text-xs text-muted sm:col-span-2">
                      Times are saved as absolute dates and displayed in each user’s local timezone.
                    </p>
                  </form>
                )}
              </section>

              <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <h2 className="font-display text-lg font-bold text-fg">Scheduled sessions</h2>
                {sessions.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">No sessions are scheduled for your assigned class groups.</p>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {sessions.map((session) => {
                      const learners = (workspace?.groupLearners ?? []).filter(
                        (learner) => learner.classGroupId === session.classGroupId
                      );
                      const attendance = workspace?.sessionAttendance.filter(
                        (record) => record.sessionId === session.id
                      ) ?? [];
                      const attendanceByLearner = new Map(
                        attendance.map((record) => [record.learnerId, record.status])
                      );
                      const now = Date.now();
                      const started = new Date(session.startsAt).getTime() <= now;
                      const ended = new Date(session.endsAt).getTime() < now;
                      return (
                        <li key={session.id} className="rounded-xl border border-line bg-surface-2 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                                {session.courseTitle} · {session.cohortName} · {session.classGroupName}
                              </p>
                              <h3 className="mt-1 font-display font-bold text-fg">{session.title}</h3>
                              <p className="mt-1 text-sm text-muted">
                                {formatSessionDate(session.startsAt)} – {new Date(session.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                              </p>
                              {session.description && (
                                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{session.description}</p>
                              )}
                              {session.location && <p className="mt-2 text-sm text-muted">Location: {session.location}</p>}
                              {session.meetingUrl && (
                                <a
                                  href={session.meetingUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-2 inline-flex font-semibold text-accent underline-offset-4 hover:underline"
                                >
                                  Open meeting link
                                </a>
                              )}
                            </div>
                            <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted">
                              {ended ? "Completed" : started ? "In progress" : "Upcoming"}
                            </span>
                          </div>
                          {ended ? (
                            <details className="mt-4 border-t border-line pt-3">
                              <summary className="cursor-pointer text-sm font-semibold text-fg">
                                Take attendance · {attendance.length} of {learners.length} marked
                              </summary>
                              {learners.length ? (
                                <ul className="mt-3 divide-y divide-line">
                                  {learners.map((learner) => {
                                    const attendanceKey = `${session.id}:${learner.userId}`;
                                    return (
                                      <li key={learner.userId} className="flex flex-wrap items-center justify-between gap-3 py-2">
                                        <span className="text-sm text-fg">{learner.fullName}</span>
                                        <select
                                          aria-label={`Attendance for ${learner.fullName}`}
                                          value={attendanceByLearner.get(learner.userId) ?? ""}
                                          disabled={savingAttendance === attendanceKey}
                                          onChange={(event) => {
                                            void setAttendance(
                                              session.id,
                                              learner.userId,
                                              parseAttendanceStatus(event.target.value)
                                            );
                                          }}
                                          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg disabled:opacity-60"
                                        >
                                          <option value="">Not marked</option>
                                          <option value="present">Present</option>
                                          <option value="absent">Absent</option>
                                          <option value="excused">Excused</option>
                                        </select>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <p className="mt-3 text-sm text-muted">No active learners are assigned to this class group.</p>
                              )}
                            </details>
                          ) : (
                            <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
                              Attendance opens once the session has ended.
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
