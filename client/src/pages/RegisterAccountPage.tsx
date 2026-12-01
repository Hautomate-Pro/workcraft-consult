import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Container } from "../components/Container";
import { FormField } from "../components/FormField";
import { PageHero } from "../components/PageHero";
import { commonContent, formContent, registrationContent } from "../content";
import { ApiError, fetchAccountInvitation, registerAccount } from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type RegistrationErrors = Partial<Record<"fullName" | "email" | "password" | "confirmPassword", string>>;

export function RegisterAccountPage() {
  useDocumentTitle(formContent.registrationPageTitle);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [searchParams] = useSearchParams();
  const invitationToken = searchParams.get("invite") ?? "";
  const [invitationState, setInvitationState] = useState<"idle" | "loading" | "valid" | "invalid" | "error">("idle");
  const [invitationEmail, setInvitationEmail] = useState("");
  const [invitationExpiresAt, setInvitationExpiresAt] = useState("");
  const [invitationError, setInvitationError] = useState("");

  useEffect(() => {
    let active = true;
    if (!invitationToken) {
      setInvitationState("idle");
      setInvitationEmail("");
      setInvitationExpiresAt("");
      setInvitationError("");
      return () => {
        active = false;
      };
    }

    setInvitationState("loading");
    fetchAccountInvitation(invitationToken)
      .then((invitation) => {
        if (!active) return;
        setInvitationEmail(invitation.email);
        setInvitationExpiresAt(invitation.expiresAt);
        setInvitationError("");
        setInvitationState("valid");
        setEmail(invitation.email);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 404) {
          setInvitationState("invalid");
          return;
        }
        setInvitationError(cause instanceof Error ? cause.message : commonContent.submitError);
        setInvitationState("error");
      });

    return () => {
      active = false;
    };
  }, [invitationToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: RegistrationErrors = {};
    if (!fullName.trim()) next.fullName = formContent.required;
    if (!email.trim()) next.email = formContent.required;
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = formContent.invalidEmail;
    if (invitationToken && invitationState !== "valid") next.email = registrationContent.invitationInvalid;
    else if (invitationToken && email.trim().toLowerCase() !== invitationEmail.toLowerCase()) {
      next.email = registrationContent.invitationInvalid;
    }
    if (password.length < 12) next.password = formContent.passwordMinimum;
    else if (new TextEncoder().encode(password).length > 72) next.password = formContent.passwordMaximum;
    if (confirmPassword !== password) next.confirmPassword = formContent.passwordsDoNotMatch;
    setErrors(next);
    setErrorMessage("");
    setStatus("idle");
    if (Object.keys(next).length > 0) return;

    setStatus("sending");
    try {
      await registerAccount({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        ...(invitationToken ? { invitationToken } : {}),
      });
      setStatus("success");
      setFullName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      setStatus("error");
      setErrorMessage(error instanceof Error ? error.message : formContent.registrationError || commonContent.submitError);
    }
  }

  return (
    <>
      <PageHero
        eyebrow={registrationContent.eyebrow}
        title={registrationContent.title}
        description={registrationContent.intro}
      />
      <section className="bg-bg py-14 sm:py-20">
        <Container className="max-w-lg">
          <form onSubmit={handleSubmit} noValidate className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            {invitationState === "loading" && (
              <p role="status" className="mb-5 text-sm text-muted">{registrationContent.invitationChecking}</p>
            )}
            {invitationState === "valid" && (
              <p className="mb-5 rounded-lg border border-ok/30 bg-surface-2 p-3 text-sm text-ok">
                {registrationContent.invitationFor} <strong>{invitationEmail}</strong>.{" "}
                {registrationContent.invitationExpires} {new Date(invitationExpiresAt).toLocaleString()}.
              </p>
            )}
            {invitationState === "invalid" && (
              <p role="alert" className="mb-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
                {registrationContent.invitationInvalid}
              </p>
            )}
            {invitationState === "error" && (
              <p role="alert" className="mb-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
                {invitationError}
              </p>
            )}
            <div className="space-y-5">
              <FormField
                id="registration-full-name"
                name="fullName"
                label={formContent.fullName}
                autoComplete="name"
                required
                value={fullName}
                error={errors.fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
              <FormField
                id="registration-email"
                name="email"
                type="email"
                label={formContent.email}
                autoComplete="email"
                required
                readOnly={Boolean(invitationToken && invitationState === "valid")}
                value={email}
                error={errors.email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <div>
                <FormField
                  id="registration-password"
                  name="password"
                  type="password"
                  label={formContent.password}
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  required
                  value={password}
                  error={errors.password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <p className="mt-1.5 text-xs text-muted">{registrationContent.passwordHint}</p>
              </div>
              <FormField
                id="registration-confirm-password"
                name="confirmPassword"
                type="password"
                label={formContent.confirmPassword}
                autoComplete="new-password"
                minLength={12}
                required
                value={confirmPassword}
                error={errors.confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
            {status === "success" && (
              <p role="status" className="mt-5 rounded-lg border border-ok/30 bg-surface-2 p-3 text-sm text-ok">
                {formContent.registrationSuccess}
              </p>
            )}
            {status === "error" && (
              <p role="alert" className="mt-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
                {errorMessage || commonContent.submitError}
              </p>
            )}
            <button type="submit" disabled={status === "sending" || Boolean(invitationToken && invitationState !== "valid")} className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-fg transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-60">
              {status === "sending" ? formContent.sending : formContent.createAccount}
            </button>
            <p className="mt-5 text-center text-sm text-muted">
              Already have an account?{" "}
              <Link to="/learner-portal" className="font-semibold text-accent underline-offset-4 hover:underline">
                {formContent.signIn}
              </Link>
            </p>
          </form>
        </Container>
      </section>
    </>
  );
}
