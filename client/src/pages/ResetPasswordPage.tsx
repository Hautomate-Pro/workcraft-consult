import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Container } from "../components/Container";
import { FormField } from "../components/FormField";
import { PageHero } from "../components/PageHero";
import { resetPassword } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function ResetPasswordPage() {
  useDocumentTitle("Choose a new password");
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: { password?: string; confirm?: string } = {};
    if (password.length < 12) next.password = "Password must be at least 12 characters.";
    else if (new TextEncoder().encode(password).length > 72) next.password = "Password must not exceed 72 bytes.";
    if (confirm !== password) next.confirm = "Passwords do not match.";
    setErrors(next);
    setMessage("");
    if (Object.keys(next).length > 0) return;

    setStatus("sending");
    try {
      await resetPassword(token, password);
      setStatus("done");
    } catch (err) {
      setStatus("idle");
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  const invalidLink = !/^[a-f0-9]{64}$/i.test(token);

  return (
    <>
      <PageHero eyebrow="Account" title="Choose a new password" description="Pick a password you do not use anywhere else." />
      <section className="bg-bg py-14 sm:py-20">
        <Container className="max-w-lg">
          <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            {status === "done" ? (
              <div role="status">
                <p className="font-semibold text-fg">Password updated</p>
                <p className="mt-2 text-sm text-muted">You can now sign in with your new password.</p>
                <Link
                  to="/learner-portal"
                  className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-fg transition hover:brightness-105"
                >
                  Go to sign in
                </Link>
              </div>
            ) : invalidLink ? (
              <p role="alert" className="text-sm text-bad">
                This reset link is not valid.{" "}
                <Link to="/forgot-password" className="font-semibold text-accent underline-offset-4 hover:underline">
                  Request a new one
                </Link>
                .
              </p>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                <div className="space-y-5">
                  <FormField
                    id="reset-password"
                    name="password"
                    type="password"
                    label="New password"
                    autoComplete="new-password"
                    required
                    value={password}
                    error={errors.password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <FormField
                    id="reset-confirm"
                    name="confirm"
                    type="password"
                    label="Confirm new password"
                    autoComplete="new-password"
                    required
                    value={confirm}
                    error={errors.confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </div>
                <p className="mt-3 text-xs text-muted">At least 12 characters.</p>
                {message && (
                  <p role="alert" className="mt-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
                    {message}{" "}
                    <Link to="/forgot-password" className="font-semibold underline underline-offset-4">
                      Request a new link
                    </Link>
                  </p>
                )}
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-fg transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-60"
                >
                  {status === "sending" ? "Saving…" : "Update password"}
                </button>
              </form>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
