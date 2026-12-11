import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Container } from "../components/Container";
import { FormField } from "../components/FormField";
import { PageHero } from "../components/PageHero";
import { commonContent, formContent, registrationContent } from "../content";
import {
  ApiError,
  fetchAccountInvitation,
  startRegistrationPayment,
  verifyRegistrationPayment,
} from "../lib/api";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type RegistrationErrors = Partial<Record<"fullName" | "email" | "password" | "confirmPassword", string>>;
type Invitation = Awaited<ReturnType<typeof fetchAccountInvitation>>;
type PaymentState = "idle" | "starting" | "checking" | "pending" | "paid" | "failed" | "error";
const INVITATION_STORAGE_KEY = "workcraft-registration-invitation";

function formatTuition(amountMinor: number, currency: "NGN" | "GBP") {
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-GB", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

export function RegisterAccountPage() {
  useDocumentTitle(formContent.registrationPageTitle);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [invitationState, setInvitationState] = useState<"idle" | "loading" | "valid" | "invalid" | "error">("idle");
  const [invitationError, setInvitationError] = useState("");
  const [searchParams] = useSearchParams();
  const paymentId = searchParams.get("paymentId") ?? "";
  const providerReference = searchParams.get("reference") ?? searchParams.get("trxref") ?? undefined;
  const checkoutSessionId = searchParams.get("session_id") ?? undefined;
  const invitationToken =
    searchParams.get("invite") ?? sessionStorage.getItem(INVITATION_STORAGE_KEY) ?? "";
  const paymentCancelled = searchParams.get("payment") === "cancelled";

  const checkPayment = useCallback(async () => {
    setPaymentState("checking");
    setErrorMessage("");
    try {
      const result = await verifyRegistrationPayment(paymentId, {
        ...(providerReference ? { providerReference } : {}),
        ...(checkoutSessionId ? { checkoutSessionId } : {}),
      });
      setPaymentState(result.status);
      if (result.status === "paid") sessionStorage.removeItem(INVITATION_STORAGE_KEY);
    } catch (cause) {
      setPaymentState("error");
      setErrorMessage(cause instanceof Error ? cause.message : commonContent.submitError);
    }
  }, [checkoutSessionId, paymentId, providerReference]);

  useEffect(() => {
    if (!paymentId) return;
    void checkPayment();
  }, [checkPayment, paymentId]);

  useEffect(() => {
    let active = true;
    if (!invitationToken || paymentId) {
      setInvitationState("idle");
      setInvitation(null);
      setInvitationError("");
      return () => {
        active = false;
      };
    }

    setInvitationState("loading");
    fetchAccountInvitation(invitationToken)
      .then((result) => {
        if (!active) return;
        setInvitation(result);
        setEmail(result.email);
        setInvitationError("");
        setInvitationState("valid");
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
  }, [invitationToken, paymentId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: RegistrationErrors = {};
    if (!fullName.trim()) next.fullName = formContent.required;
    if (!email.trim()) next.email = formContent.required;
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = formContent.invalidEmail;
    if (!invitationToken || invitationState !== "valid") next.email = registrationContent.invitationInvalid;
    else if (email.trim().toLowerCase() !== invitation?.email.toLowerCase()) {
      next.email = registrationContent.invitationInvalid;
    }
    if (password.length < 12) next.password = formContent.passwordMinimum;
    else if (new TextEncoder().encode(password).length > 72) next.password = formContent.passwordMaximum;
    if (confirmPassword !== password) next.confirmPassword = formContent.passwordsDoNotMatch;
    setErrors(next);
    setErrorMessage("");
    if (Object.keys(next).length > 0) return;

    setPaymentState("starting");
    try {
      const checkout = await startRegistrationPayment({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        invitationToken,
      });
      sessionStorage.setItem(INVITATION_STORAGE_KEY, invitationToken);
      window.location.assign(checkout.checkoutUrl);
    } catch (cause) {
      setPaymentState("error");
      setErrorMessage(cause instanceof Error ? cause.message : formContent.registrationError || commonContent.submitError);
    }
  }

  const showInvitationForm = Boolean(invitationToken) && !paymentId;

  return (
    <>
      <PageHero
        eyebrow={registrationContent.eyebrow}
        title={registrationContent.title}
        description={registrationContent.intro}
      />
      <section className="bg-bg py-14 sm:py-20">
        <Container className="max-w-lg">
          <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            {paymentId ? (
              <div aria-live="polite">
                {paymentState === "checking" && (
                  <p role="status" className="text-sm text-muted">Checking payment with the gateway…</p>
                )}
                {paymentState === "paid" && (
                  <>
                    <h2 className="font-display text-xl font-bold text-fg">Payment confirmed</h2>
                    <p className="mt-3 text-sm text-muted">
                      Your learner account has been created and is pending administrator approval.
                    </p>
                    <Link to="/learner-portal" className="mt-5 inline-flex font-semibold text-accent underline-offset-4 hover:underline">
                      Sign in
                    </Link>
                  </>
                )}
                {paymentState === "pending" && (
                  <>
                    <p className="text-sm text-muted">
                      The gateway has not confirmed this payment yet. You can check again in a moment.
                    </p>
                    <button type="button" onClick={() => void checkPayment()} className="mt-5 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-brand-fg">
                      Check payment status
                    </button>
                  </>
                )}
                {paymentState === "failed" && (
                  <>
                    <p role="alert" className="text-sm text-bad">
                      This payment was not completed. Your invitation is still available if it has not expired.
                    </p>
                    {invitationToken && (
                      <Link to={`/register?invite=${encodeURIComponent(invitationToken)}`} className="mt-5 inline-flex font-semibold text-accent underline-offset-4 hover:underline">
                        Return to invitation
                      </Link>
                    )}
                  </>
                )}
                {paymentState === "error" && (
                  <>
                    <p role="alert" className="text-sm text-bad">{errorMessage || commonContent.submitError}</p>
                    <button type="button" onClick={() => void checkPayment()} className="mt-5 rounded-lg border border-line px-4 py-2 text-sm font-bold text-fg">
                      Retry status check
                    </button>
                  </>
                )}
              </div>
            ) : showInvitationForm ? (
              <form onSubmit={handleSubmit} noValidate>
                {invitationState === "loading" && (
                  <p role="status" className="mb-5 text-sm text-muted">{registrationContent.invitationChecking}</p>
                )}
                {invitationState === "valid" && invitation && (
                  <div className="mb-5 rounded-lg border border-ok/30 bg-surface-2 p-3 text-sm text-ok">
                    <p>{registrationContent.invitationFor} <strong>{invitation.email}</strong>.</p>
                    <p className="mt-1 text-fg">
                      {invitation.courseTitle} · {invitation.cohortName}
                    </p>
                    <p className="mt-1 font-bold text-fg">
                      Tuition: {formatTuition(invitation.amountMinor, invitation.currency)} via{" "}
                      {invitation.paymentProvider === "paystack" ? "Paystack" : "Stripe"}
                    </p>
                    <p className="mt-1 text-muted">
                      Invitation expires {new Date(invitation.expiresAt).toLocaleString()}.
                    </p>
                  </div>
                )}
                {paymentCancelled && (
                  <p role="status" className="mb-5 rounded-lg border border-line bg-surface-2 p-3 text-sm text-muted">
                    Checkout was cancelled. Your invitation is still available; you can try again below.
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
                    readOnly
                    value={email}
                    error={errors.email}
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
                {paymentState === "error" && (
                  <p role="alert" className="mt-5 rounded-lg border border-bad/30 bg-surface-2 p-3 text-sm text-bad">
                    {errorMessage || commonContent.submitError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={paymentState === "starting" || invitationState !== "valid"}
                  className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-fg transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-60"
                >
                  {paymentState === "starting" ? "Opening secure checkout…" : "Continue to payment"}
                </button>
                <p className="mt-4 text-center text-xs text-muted">
                  Your account is created only after payment is verified, and will then need administrator approval.
                </p>
              </form>
            ) : (
              <div>
                <h2 className="font-display text-xl font-bold text-fg">Invitation required</h2>
                <p className="mt-3 text-sm text-muted">
                  Learner registration is invitation-only. Use the registration link sent to you after your interest has been reviewed.
                </p>
                <Link to="/programmes" className="mt-5 inline-flex font-semibold text-accent underline-offset-4 hover:underline">
                  View programmes
                </Link>
              </div>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
