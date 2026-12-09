import { useEffect, useState, type FormEvent } from "react";
import {
  fetchProjectGroupMessages,
  sendProjectGroupMessage,
  type ProjectGroupMember,
  type ProjectGroupMessage,
} from "../lib/api";
import { useAuth } from "../lib/auth";

function formatMessageDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function ProjectGroupDiscussion({ projectGroupId }: { projectGroupId: string }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ProjectGroupMessage[]>([]);
  const [members, setMembers] = useState<ProjectGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchProjectGroupMessages(projectGroupId)
      .then((result) => {
        if (active) {
          setMessages(result.messages);
          setMembers(result.members);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load group messages.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectGroupId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const messageBody = body.trim();
    if (!messageBody) return;
    setSending(true);
    setError("");
    try {
      const result = await sendProjectGroupMessage(
        projectGroupId,
        messageBody,
        mentionedUserIds
      );
      setMessages((current) => [...current, result.message].slice(-100));
      setBody("");
      setMentionedUserIds([]);
      setNotificationMessage(result.notificationMessage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send your message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <h3 className="font-semibold text-fg">Project group discussion</h3>
      <p className="mt-1 text-xs leading-5 text-muted">
        Messages are visible to active learners and assigned instructors in this group.
      </p>
      {loading ? (
        <p role="status" className="mt-4 text-sm text-muted">Loading discussion…</p>
      ) : messages.length ? (
        <ol aria-label="Project group messages" className="mt-4 max-h-80 space-y-3 overflow-y-auto">
          {messages.map((message) => (
            <li key={message.id} className="rounded-lg border border-line bg-surface p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-fg">{message.authorName}</p>
                <time dateTime={message.createdAt} className="text-xs text-muted">
                  {formatMessageDate(message.createdAt)}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted">
                {message.body}
              </p>
              {message.mentionedUserIds.length > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Mentioned: {message.mentionedUserIds
                    .map((id) => members.find((member) => member.userId === id)?.fullName)
                    .filter((name): name is string => Boolean(name))
                    .join(", ")}
                </p>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-muted">No messages yet. Start the group discussion.</p>
      )}
      {messages.length === 100 && (
        <p className="mt-2 text-xs text-muted">Showing the latest 100 messages.</p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
        <label htmlFor={`group-message-${projectGroupId}`} className="sr-only">
          Write a message to your project group
        </label>
        <textarea
          id={`group-message-${projectGroupId}`}
          required
          maxLength={2000}
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write a message…"
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
        />
        {members.some((member) => member.userId !== user?.id) && (
          <fieldset>
            <legend className="text-sm font-semibold text-fg">Mention group members</legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {members
                .filter((member) => member.userId !== user?.id)
                .map((member) => (
                  <label key={member.userId} className="inline-flex items-center gap-2 text-sm text-muted">
                    <input
                      type="checkbox"
                      checked={mentionedUserIds.includes(member.userId)}
                      onChange={(event) =>
                        setMentionedUserIds((current) =>
                          event.target.checked
                            ? [...current, member.userId]
                            : current.filter((id) => id !== member.userId)
                        )
                      }
                    />
                    {member.fullName}
                  </label>
                ))}
            </div>
          </fieldset>
        )}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {notificationMessage && (
          <p role="status" className="text-sm text-muted">{notificationMessage}</p>
        )}
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="min-h-9 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg disabled:opacity-60"
        >
          {sending ? "Sending…" : "Send message"}
        </button>
      </form>
    </section>
  );
}
