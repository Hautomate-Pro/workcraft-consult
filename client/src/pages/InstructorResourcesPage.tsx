import { useEffect, useMemo, useState, type FormEvent } from "react";
import { LessonOrderPanel } from "../components/LessonOrderPanel";
import { Link } from "react-router-dom";
import { Container } from "../components/Container";
import { PageHero } from "../components/PageHero";
import {
  createLearningResourceUpload,
  createLearningResource,
  createLearningAnnouncement,
  createLearningResourceVersion,
  fetchLearningWorkspace,
  uploadLearningResourceFile,
  type LearningResourceKind,
  type LearningWorkspace,
} from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

const resourceKinds: { value: LearningResourceKind; label: string }[] = [
  { value: "document", label: "Document" },
  { value: "slides", label: "Slides" },
  { value: "template", label: "Template" },
  { value: "recording", label: "Recording" },
  { value: "link", label: "Link" },
];

export function InstructorResourcesPage() {
  useDocumentTitle("Instructor resources");
  const [workspace, setWorkspace] = useState<LearningWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "warning">("success");
  const [classGroupId, setClassGroupId] = useState("");
  const [announcementClassGroupId, setAnnouncementClassGroupId] = useState("");
  const [announcementMentionedUserIds, setAnnouncementMentionedUserIds] = useState<string[]>([]);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [module, setModule] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<LearningResourceKind>("document");
  const [url, setUrl] = useState("");
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [resourceFileInputKey, setResourceFileInputKey] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [releaseAt, setReleaseAt] = useState("");
  const [required, setRequired] = useState(false);
  const [published, setPublished] = useState(false);
  const [versionResourceId, setVersionResourceId] = useState("");
  const [versionUrl, setVersionUrl] = useState("");
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionFileInputKey, setVersionFileInputKey] = useState(0);
  const [versionUploadProgress, setVersionUploadProgress] = useState<number | null>(null);
  const [changeNote, setChangeNote] = useState("");

  async function loadWorkspace() {
    setWorkspace(await fetchLearningWorkspace());
  }

  useEffect(() => {
    let active = true;
    fetchLearningWorkspace()
      .then((data) => {
        if (active) setWorkspace(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load assigned groups.");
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
      if (course.classGroupId && !groups.has(course.classGroupId)) {
        groups.set(course.classGroupId, {
          id: course.classGroupId,
          cohortId: course.cohortId ?? "",
          label: `${course.courseTitle} · ${course.cohortName} · ${course.classGroupName ?? "Class group"}`,
        });
      }
    }
    return [...groups.values()];
  }, [workspace]);
  const announcementMentionCandidates =
    workspace?.groupLearners
      .filter((learner) => learner.classGroupId === announcementClassGroupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName)) ?? [];
  const selectedVersionResource = workspace?.resources.find(
    (resource) => resource.id === versionResourceId
  );
  const resourceCompletion = new Map(
    (workspace?.resources ?? []).map((resource) => {
      const learners = (workspace?.groupLearners ?? []).filter(
        (learner) =>
          learner.cohortId === resource.cohortId &&
          (!resource.classGroupId || learner.classGroupId === resource.classGroupId)
      );
      const completedLearnerIds = new Set(
        (workspace?.resourceProgress ?? [])
          .filter(
            (progress) =>
              progress.resourceId === resource.id && progress.completedAt
          )
          .map((progress) => progress.learnerId)
      );
      return [resource.id, { learners, completedLearnerIds }] as const;
    })
  );

  async function submitResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const group = assignedGroups.find((item) => item.id === classGroupId);
    if (!group) {
      setError("Select one of your assigned class groups.");
      return;
    }
    if (!resourceFile && !url.trim()) {
      setError("Enter a hosted resource URL or choose a file to upload.");
      return;
    }
    if (
      resourceFile &&
      (kind === "recording" || kind === "link")
    ) {
      setError("Recordings and links must use a hosted URL.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      let uploadId: string | undefined;
      if (resourceFile) {
        const upload = await createLearningResourceUpload({
          cohortId: group.cohortId,
          classGroupId: group.id,
          fileName: resourceFile.name,
          sizeBytes: resourceFile.size,
        });
        setUploadProgress(0);
        await uploadLearningResourceFile(
          upload.uploadUrl,
          resourceFile,
          upload.uploadFields,
          setUploadProgress
        );
        uploadId = upload.uploadId;
      }
      await createLearningResource({
        cohortId: group.cohortId,
        classGroupId: group.id,
        module,
        title,
        description: description || undefined,
        kind,
        url: resourceFile ? undefined : url,
        uploadId,
        required,
        releaseAt: releaseAt ? new Date(releaseAt).toISOString() : undefined,
        published,
      });
      await loadWorkspace();
      setTitle("");
      setDescription("");
      setModule("");
      setUrl("");
      setResourceFile(null);
      setResourceFileInputKey((key) => key + 1);
      setReleaseAt("");
      setRequired(false);
      setPublished(false);
      setMessage("Resource saved.");
      setMessageTone("success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this resource.");
    } finally {
      setUploadProgress(null);
      setSaving(false);
    }
  }

  async function submitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!versionResourceId) {
      setError("Choose a resource to version.");
      return;
    }
    if (!versionFile && !versionUrl.trim()) {
      setError("Enter an updated URL or choose a replacement file.");
      return;
    }
    if (
      versionFile &&
      (!selectedVersionResource ||
        selectedVersionResource.kind === "recording" ||
        selectedVersionResource.kind === "link")
    ) {
      setError("Recordings and links must use a hosted URL.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      let uploadId: string | undefined;
      if (versionFile && selectedVersionResource) {
        const upload = await createLearningResourceUpload({
          cohortId: selectedVersionResource.cohortId,
          classGroupId: selectedVersionResource.classGroupId,
          fileName: versionFile.name,
          sizeBytes: versionFile.size,
        });
        setVersionUploadProgress(0);
        await uploadLearningResourceFile(
          upload.uploadUrl,
          versionFile,
          upload.uploadFields,
          setVersionUploadProgress
        );
        uploadId = upload.uploadId;
      }
      await createLearningResourceVersion(versionResourceId, {
        url: versionFile ? undefined : versionUrl,
        uploadId,
        changeNote: changeNote || undefined,
      });
      await loadWorkspace();
      setVersionUrl("");
      setVersionFile(null);
      setVersionFileInputKey((key) => key + 1);
      setChangeNote("");
      setMessage("New resource version saved.");
      setMessageTone("success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this version.");
    } finally {
      setVersionUploadProgress(null);
      setSaving(false);
    }
  }

  async function submitAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const group = assignedGroups.find((item) => item.id === announcementClassGroupId);
    if (!group) {
      setError("Select one of your assigned class groups.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await createLearningAnnouncement({
        cohortId: group.cohortId,
        classGroupId: group.id,
        mentionedUserIds: announcementMentionedUserIds,
        title: announcementTitle,
        body: announcementBody,
      });
      setAnnouncementTitle("");
      setAnnouncementBody("");
      setAnnouncementMentionedUserIds([]);
      setMessage(result.notificationMessage);
      setMessageTone(result.notificationStatus === "sent" ? "success" : "warning");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not publish this announcement.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Instructor workspace"
        title="Course resources"
        description="Manage learning materials and announcements for your assigned class groups."
      />
      <section className="bg-bg py-10 sm:py-14">
        <Container className="max-w-5xl">
          {error && <p role="alert" className="mb-5 rounded-lg border border-bad/30 bg-surface p-3 text-sm text-bad">{error}</p>}
          {message && (
            <p
              role={messageTone === "warning" ? "alert" : "status"}
              className={`mb-5 rounded-lg border p-3 text-sm ${
                messageTone === "success"
                  ? "border-line bg-surface text-fg"
                  : "border-bad/30 bg-surface text-bad"
              }`}
            >
              {message}
            </p>
          )}
          {loading ? (
            <p role="status" className="py-16 text-center text-sm text-muted">Loading assigned groups…</p>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <h2 className="font-display text-lg font-bold text-fg">Add a resource</h2>
                <p className="mt-2 text-sm leading-6 text-muted">Upload PDF, Office/OpenDocument, CSV/TXT, or PNG/JPEG/WebP/GIF files up to 25 MB, or add a hosted link. Keep video recordings on a hosted service.</p>
                {assignedGroups.length === 0 ? (
                  <p className="mt-5 rounded-lg bg-surface-2 p-4 text-sm leading-6 text-muted">
                    No class groups are assigned to your instructor account yet. Ask an admin to assign you as a trainer or assessor to a class group. Project milestones and reviews are on{" "}
                    <Link to="/instructor/projects" className="font-semibold text-accent underline-offset-4 hover:underline">
                      Project work
                    </Link>.
                  </p>
                ) : (
                  <form onSubmit={submitResource} className="mt-5 grid gap-3">
                    <label className="grid gap-1 text-sm font-semibold text-fg">Assigned class group
                      <select required value={classGroupId} onChange={(event) => setClassGroupId(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                        <option value="">Select a group</option>
                        {assignedGroups.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}
                      </select>
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-sm font-semibold text-fg">Module / week
                        <input required maxLength={120} value={module} onChange={(event) => setModule(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-fg">Resource type
                        <select value={kind} onChange={(event) => {
                          const nextKind = event.target.value as LearningResourceKind;
                          setKind(nextKind);
                          if (nextKind === "recording" || nextKind === "link") {
                            setResourceFile(null);
                            setResourceFileInputKey((key) => key + 1);
                          }
                        }} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                          {resourceKinds.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      </label>
                    </div>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Title
                      <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Description
                      <textarea maxLength={2000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Hosted resource URL
                      <input required={!resourceFile} type="url" maxLength={2048} value={url} onChange={(event) => {
                        const nextUrl = event.target.value;
                        setUrl(nextUrl);
                        if (nextUrl && resourceFile) {
                          setResourceFile(null);
                          setResourceFileInputKey((key) => key + 1);
                        }
                      }} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    {kind !== "recording" && kind !== "link" && (
                      <label className="grid gap-1 text-sm font-semibold text-fg">Or upload a file
                        <input
                          key={resourceFileInputKey}
                          type="file"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.csv,.txt,.png,.jpg,.jpeg,.webp,.gif"
                          onChange={(event) => {
                            const selectedFile = event.target.files?.[0] ?? null;
                            setResourceFile(selectedFile);
                            if (selectedFile) setUrl("");
                          }}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
                        />
                      </label>
                    )}
                    {uploadProgress !== null && (
                      <p role="status" className="text-sm text-muted">Uploading course file: {uploadProgress}%</p>
                    )}
                    <label className="grid gap-1 text-sm font-semibold text-fg">Release date (optional)
                      <input type="datetime-local" value={releaseAt} onChange={(event) => setReleaseAt(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    <label className="flex items-center gap-2 text-sm text-fg">
                      <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
                      Required resource
                    </label>
                    <label className="flex items-center gap-2 text-sm text-fg">
                      <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />
                      Publish when released
                    </label>
                    <button disabled={saving} className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60">{saving ? "Saving…" : "Save resource"}</button>
                  </form>
                )}
              </section>

              <div className="space-y-6">
                <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                  <h2 className="font-display text-lg font-bold text-fg">Publish an announcement</h2>
                  <p className="mt-2 text-sm text-muted">Active learners in the selected class group will receive an email alert.</p>
                  {assignedGroups.length === 0 ? (
                    <p className="mt-3 text-sm leading-6 text-muted">
                      No class groups are assigned to your instructor account yet. Ask an admin to assign you as a trainer or assessor to a class group. Project milestones and reviews are on{" "}
                      <Link to="/instructor/projects" className="font-semibold text-accent underline-offset-4 hover:underline">
                        Project work
                      </Link>.
                    </p>
                  ) : (
                    <form onSubmit={submitAnnouncement} className="mt-4 grid gap-3">
                      <label className="grid gap-1 text-sm font-semibold text-fg">Assigned class group
                        <select
                          required
                          value={announcementClassGroupId}
                          onChange={(event) => {
                            setAnnouncementClassGroupId(event.target.value);
                            setAnnouncementMentionedUserIds([]);
                          }}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                        >
                          <option value="">Select a group</option>
                          {assignedGroups.map((group) => (
                            <option key={group.id} value={group.id}>{group.label}</option>
                          ))}
                        </select>
                      </label>
                      <fieldset className="grid gap-2">
                        <legend className="text-sm font-semibold text-fg">Personal mentions (optional)</legend>
                        <p className="text-xs text-muted">
                          Select up to 100 learners. They receive a personal email instead of the standard class email.
                        </p>
                        {announcementMentionCandidates.length > 0 ? (
                          <div className="max-h-48 overflow-y-auto rounded-lg border border-line bg-surface-2 p-2">
                            {announcementMentionCandidates.map((learner) => (
                              <label key={learner.userId} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-fg hover:bg-surface">
                                <input
                                  type="checkbox"
                                  checked={announcementMentionedUserIds.includes(learner.userId)}
                                  onChange={(event) =>
                                    setAnnouncementMentionedUserIds((current) =>
                                      event.target.checked
                                        ? [...current, learner.userId]
                                        : current.filter((id) => id !== learner.userId)
                                    )
                                  }
                                />
                                <span>{learner.fullName} <span className="text-muted">· {learner.email}</span></span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted">No active learners are available to mention in this class.</p>
                        )}
                      </fieldset>
                      <label className="grid gap-1 text-sm font-semibold text-fg">Title
                        <input
                          required
                          minLength={2}
                          maxLength={200}
                          value={announcementTitle}
                          onChange={(event) => setAnnouncementTitle(event.target.value)}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-fg">Message
                        <textarea
                          required
                          maxLength={5000}
                          rows={4}
                          value={announcementBody}
                          onChange={(event) => setAnnouncementBody(event.target.value)}
                          className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                        />
                      </label>
                      <button
                        disabled={saving}
                        className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
                      >
                        Publish announcement
                      </button>
                    </form>
                  )}
                </section>

                <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                  <h2 className="font-display text-lg font-bold text-fg">Create a new version</h2>
                  <form onSubmit={submitVersion} className="mt-4 grid gap-3">
                    <label className="grid gap-1 text-sm font-semibold text-fg">Resource
                      <select required value={versionResourceId} onChange={(event) => {
                        setVersionResourceId(event.target.value);
                        setVersionFile(null);
                        setVersionFileInputKey((key) => key + 1);
                        setVersionUrl("");
                      }} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                        <option value="">Select a resource</option>
                        {workspace?.resources.map((resource) => <option key={resource.resourceKey} value={resource.id}>{resource.title} · v{resource.version}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-semibold text-fg">Updated hosted URL
                      <input required={!versionFile} type="url" maxLength={2048} value={versionUrl} onChange={(event) => {
                        const nextUrl = event.target.value;
                        setVersionUrl(nextUrl);
                        if (nextUrl && versionFile) {
                          setVersionFile(null);
                          setVersionFileInputKey((key) => key + 1);
                        }
                      }} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    {selectedVersionResource &&
                      selectedVersionResource.kind !== "recording" &&
                      selectedVersionResource.kind !== "link" && (
                        <label className="grid gap-1 text-sm font-semibold text-fg">Or upload a replacement file
                          <input
                            key={versionFileInputKey}
                            type="file"
                            accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.csv,.txt,.png,.jpg,.jpeg,.webp,.gif"
                            onChange={(event) => {
                              const selectedFile = event.target.files?.[0] ?? null;
                              setVersionFile(selectedFile);
                              if (selectedFile) setVersionUrl("");
                            }}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
                          />
                        </label>
                      )}
                    {versionUploadProgress !== null && (
                      <p role="status" className="text-sm text-muted">Uploading replacement file: {versionUploadProgress}%</p>
                    )}
                    <label className="grid gap-1 text-sm font-semibold text-fg">What changed?
                      <input maxLength={1000} value={changeNote} onChange={(event) => setChangeNote(event.target.value)} className="rounded-lg border border-line bg-surface-2 px-3 py-2" />
                    </label>
                    <button disabled={saving || !workspace?.resources.length} className="min-h-10 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-bold text-fg disabled:opacity-60">{saving ? "Saving…" : "Save new version"}</button>
                  </form>
                </section>

                <LessonOrderPanel
                  resources={workspace?.resources ?? []}
                  groups={assignedGroups}
                  onSaved={loadWorkspace}
                />

                <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                  <h2 className="font-display text-lg font-bold text-fg">Assigned resources</h2>
                  {workspace?.resources.length ? (
                    <ul className="mt-4 divide-y divide-line">
                      {workspace.resources.map((resource) => (
                        <li key={resource.resourceKey} className="py-3 first:pt-0 last:pb-0">
                          <p className="font-semibold text-fg">{resource.title} · v{resource.version}</p>
                          <p className="mt-1 text-xs text-muted">
                            {resource.module} · {resource.published ? "Published" : "Draft"}
                            {resource.changeNote ? ` · ${resource.changeNote}` : ""}
                          </p>
                          {resource.fileName && (
                            <a
                              href={`/api/learning/resources/${resource.id}/download`}
                              className="mt-2 inline-flex text-xs font-semibold text-accent underline-offset-4 hover:underline"
                            >
                              Download {resource.fileName}
                            </a>
                          )}
                          {resource.published && (
                            <details className="mt-2 text-sm">
                              <summary className="cursor-pointer font-semibold text-accent">
                                Learner completion
                              </summary>
                              {resourceCompletion.get(resource.id)?.learners.length ? (
                                <div className="mt-2">
                                  <p className="text-xs text-muted">
                                    {resourceCompletion.get(resource.id)?.completedLearnerIds.size} of{" "}
                                    {resourceCompletion.get(resource.id)?.learners.length} learners completed
                                  </p>
                                  <ul className="mt-2 space-y-1">
                                    {resourceCompletion.get(resource.id)?.learners.map((learner) => {
                                      const completed = resourceCompletion
                                        .get(resource.id)
                                        ?.completedLearnerIds.has(learner.userId);
                                      return (
                                        <li key={learner.userId} className="flex items-center justify-between gap-3 text-xs">
                                          <span className="text-fg">{learner.fullName}</span>
                                          <span className={completed ? "text-ok" : "text-muted"}>
                                            {completed ? "Complete" : "Not complete"}
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              ) : (
                                <p className="mt-2 text-xs text-muted">
                                  No active learners are assigned to this resource’s class group.
                                </p>
                              )}
                            </details>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-muted">No resources have been added to your assigned groups.</p>
                  )}
                </section>
              </div>
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
