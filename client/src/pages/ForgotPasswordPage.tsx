import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Container } from "../components/Container";
import { FormField } from "../components/FormField";
import { PageHero } from "../components/PageHero";
import { requestPasswordReset } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function ForgotPasswordPage() {
  useDocumentTitle("Forgot password");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError("");
    setStatus("sending");
    try {
      await requestPasswordReset(email.trim());
      setStatus("sent");
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Account"
        title="Reset your password"
        description="Enter the email address you registered with and we will send you a reset link."
      />
      <section className="bg-bg py-14 sm:py-20">
        <Container className="max-w-lg">
          <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            {status === "sent" ? (
              <div role="status">
                <p className="font-semibold text-fg">Check your email</p>
                <p className="mt-2 text-sm text-muted">
                  If an active account exists for {email.trim()}, a reset link is on its way. It works once and expires in
                  1 hour. Check your spam folder if it does not arrive within a few minutes.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                <FormField
                  id="forgot-email"
                  name="email"
                  type="email"
                  label="Email address"
                  autoComplete="username"
                  required
                  value={email}
                  error={error}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-fg transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-60"
                >
                  {status === "sending" ? "Sending…" : "Send reset link"}
                </button>
              </form>
            )}
            <p className="mt-5 text-center text-sm text-muted">
              <Link to="/learner-portal" className="font-semibold text-accent underline-offset-4 hover:underline">
                Back to sign in
              </Link>
            </p>
          </div>
        </Container>
      </section>
    </>
  );
}
