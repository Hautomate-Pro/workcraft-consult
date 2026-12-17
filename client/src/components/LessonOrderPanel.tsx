import { useEffect, useMemo, useState } from "react";
import { reorderLearningResources, type LearningWorkspace } from "../lib/api";

type Resource = LearningWorkspace["resources"][number];
type Block = { module: string; keys: string[] };

type Props = {
  resources: Resource[];
  groups: Array<{ id: string; label: string }>;
  onSaved: () => Promise<void>;
};

function toBlocks(resources: Resource[]): Block[] {
  const blocks: Block[] = [];
  for (const resource of resources) {
    const block = blocks.find((b) => b.module === resource.module);
    if (block) block.keys.push(resource.resourceKey);
    else blocks.push({ module: resource.module, keys: [resource.resourceKey] });
  }
  return blocks;
}

const move = <T,>(list: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[from], copy[to]] = [copy[to], copy[from]];
  return copy;
};

export function LessonOrderPanel({ resources, groups, onSaved }: Props) {
  const [groupId, setGroupId] = useState("");
  const [draft, setDraft] = useState<Block[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const activeGroup = groupId || groups[0]?.id || "";
  const saved = useMemo(
    () => toBlocks(resources.filter((r) => r.classGroupId === activeGroup)),
    [resources, activeGroup]
  );
  const byKey = useMemo(() => new Map(resources.map((r) => [r.resourceKey, r])), [resources]);

  useEffect(() => setDraft(saved), [saved]);

  const flat = (blocks: Block[]) => blocks.flatMap((b) => b.keys);
  const dirty = flat(draft).join() !== flat(saved).join();

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await reorderLearningResources({ classGroupId: activeGroup, resourceKeys: flat(draft) });
      await onSaved();
      setMessage({ tone: "ok", text: "Lesson order saved." });
    } catch (reason) {
      setMessage({ tone: "bad", text: reason instanceof Error ? reason.message : "Could not save the order." });
    } finally {
      setSaving(false);
    }
  }

  const arrow =
    "inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-sm text-fg hover:bg-surface disabled:opacity-30";

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-lg font-bold text-fg">Lesson order</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        Learners see weeks and lessons in this order. Move a week or a lesson with the arrows, then save.
      </p>
      {groups.length > 1 && (
        <label className="mt-4 grid gap-1 text-sm font-semibold text-fg">
          Class group
          <select
            value={activeGroup}
            onChange={(event) => setGroupId(event.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2"
          >
            {groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
      )}
      {draft.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No resources in this class group yet.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {draft.map((block, bi) => (
            <li key={block.module} className="rounded-xl border border-line bg-surface-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-fg">{block.module}</p>
                <div className="flex gap-1">
                  <button type="button" className={arrow} disabled={bi === 0} aria-label={`Move ${block.module} up`} onClick={() => setDraft(move(draft, bi, bi - 1))}>↑</button>
                  <button type="button" className={arrow} disabled={bi === draft.length - 1} aria-label={`Move ${block.module} down`} onClick={() => setDraft(move(draft, bi, bi + 1))}>↓</button>
                </div>
              </div>
              <ol className="mt-2 divide-y divide-line">
                {block.keys.map((key, li) => (
                  <li key={key} className="flex items-center justify-between gap-2 py-2">
                    <span className="text-sm text-fg">{byKey.get(key)?.title}</span>
                    <div className="flex gap-1">
                      <button type="button" className={arrow} disabled={li === 0} aria-label={`Move ${byKey.get(key)?.title} up`} onClick={() => setDraft(draft.map((b, i) => (i === bi ? { ...b, keys: move(b.keys, li, li - 1) } : b)))}>↑</button>
                      <button type="button" className={arrow} disabled={li === block.keys.length - 1} aria-label={`Move ${byKey.get(key)?.title} down`} onClick={() => setDraft(draft.map((b, i) => (i === bi ? { ...b, keys: move(b.keys, li, li + 1) } : b)))}>↓</button>
                    </div>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}
      {message && (
        <p role={message.tone === "bad" ? "alert" : "status"} className={`mt-3 text-sm ${message.tone === "bad" ? "text-bad" : "text-ok"}`}>
          {message.text}
        </p>
      )}
      <button
        type="button"
        disabled={!dirty || saving}
        onClick={() => void save()}
        className="mt-4 min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg hover:brightness-105 disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save order"}
      </button>
    </section>
  );
}
