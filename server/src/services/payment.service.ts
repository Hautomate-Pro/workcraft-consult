import { createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { env } from "../config/env";
import {
  completeRegistrationPayment,
  getRegistrationPayment,
  getRegistrationPaymentByReference,
  markRegistrationPaymentFailed,
  saveRegistrationCheckout,
} from "../repositories/registration-payment.repository";

export class PaymentServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode = 502
  ) {
    super(message);
  }
}

type CheckoutInput = {
  paymentId: string;
  invitationId: string;
  invitationToken: string;
  email: string;
  courseTitle: string;
  cohortName: string;
  provider: "paystack" | "stripe";
  currency: "NGN" | "GBP";
  amountMinor: number;
};

function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    throw new PaymentServiceError("Stripe checkout is not configured.", 503);
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
}

function getPaystackKey() {
  if (!env.PAYSTACK_SECRET_KEY) {
    throw new PaymentServiceError("Paystack checkout is not configured.", 503);
  }
  return env.PAYSTACK_SECRET_KEY;
}

function paymentReturnUrl(paymentId: string, sessionId?: string) {
  const url = new URL("/register", env.CLIENT_ORIGIN);
  url.searchParams.set("paymentId", paymentId);
  return `${url.toString()}${sessionId ? `&session_id=${sessionId}` : ""}`;
}

function paymentCancelUrl(invitationToken: string) {
  const url = new URL("/register", env.CLIENT_ORIGIN);
  url.searchParams.set("invite", invitationToken);
  url.searchParams.set("payment", "cancelled");
  return url.toString();
}

export async function createRegistrationCheckout(input: CheckoutInput) {
  if (input.provider === "stripe") {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: input.email,
        client_reference_id: input.paymentId,
        metadata: {
          registrationPaymentId: input.paymentId,
          invitationId: input.invitationId,
        },
        payment_intent_data: {
          metadata: {
            registrationPaymentId: input.paymentId,
            invitationId: input.invitationId,
          },
        },
        line_items: [
          {
            price_data: {
              currency: input.currency.toLowerCase(),
              product_data: {
                name: `${input.courseTitle} — ${input.cohortName} tuition`,
              },
              unit_amount: input.amountMinor,
            },
            quantity: 1,
          },
        ],
        success_url: paymentReturnUrl(input.paymentId, "{CHECKOUT_SESSION_ID}"),
        cancel_url: paymentCancelUrl(input.invitationToken),
      },
      { idempotencyKey: `registration-payment-${input.paymentId}` }
    );
    if (!session.url) {
      throw new PaymentServiceError("Stripe did not return a checkout URL.");
    }
    const saved = await saveRegistrationCheckout(input.paymentId, {
      providerReference: session.id,
      checkoutUrl: session.url,
    });
    if (!saved) throw new PaymentServiceError("The payment attempt is no longer available.", 409);
    return { paymentId: input.paymentId, checkoutUrl: session.url };
  }

  const paystackKey = getPaystackKey();
  const providerReference = `wc${input.paymentId.replace(/-/g, "")}`;
  const referenceSaved = await saveRegistrationCheckout(input.paymentId, {
    providerReference,
    checkoutUrl: null,
  });
  if (!referenceSaved) {
    throw new PaymentServiceError("The payment attempt is no longer available.", 409);
  }
  const response = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${paystackKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: providerReference,
      callback_url: paymentReturnUrl(input.paymentId),
      metadata: {
        registrationPaymentId: input.paymentId,
        invitationId: input.invitationId,
      },
    }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (
    !response.ok ||
    !isRecord(payload) ||
    payload.status !== true ||
    !isRecord(payload.data) ||
    typeof payload.data.authorization_url !== "string" ||
    typeof payload.data.reference !== "string" ||
    payload.data.reference !== providerReference
  ) {
    console.error("Paystack checkout initialization failed.", {
      status: response.status,
      message: isRecord(payload) && typeof payload.message === "string" ? payload.message : undefined,
    });
    throw new PaymentServiceError("Could not start Paystack checkout. Please try again.");
  }
  const saved = await saveRegistrationCheckout(input.paymentId, {
    providerReference,
    checkoutUrl: payload.data.authorization_url,
  });
  if (!saved) throw new PaymentServiceError("The payment attempt is no longer available.", 409);
  return { paymentId: input.paymentId, checkoutUrl: payload.data.authorization_url };
}

export async function verifyRegistrationPayment(
  paymentId: string,
  suppliedReference?: string
): Promise<{
  status: "pending" | "paid" | "failed";
  amountMinor: number;
  currency: "NGN" | "GBP";
}> {
  const payment = await getRegistrationPayment(paymentId);
  if (!payment) throw new PaymentServiceError("Registration payment not found.", 404);
  if (payment.status !== "pending") {
    return {
      status: payment.status,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    };
  }
  const providerReference =
    payment.providerReference ??
    (payment.provider === "paystack"
      ? `wc${payment.id.replace(/-/g, "")}`
      : suppliedReference);
  if (!providerReference) {
    return { status: "pending", amountMinor: payment.amountMinor, currency: payment.currency };
  }
  if (suppliedReference && suppliedReference !== providerReference) {
    throw new PaymentServiceError("The payment reference does not match.", 400);
  }
  if (!payment.providerReference && payment.provider === "paystack") {
    const saved = await saveRegistrationCheckout(payment.id, {
      providerReference,
      checkoutUrl: null,
    });
    if (!saved) throw new PaymentServiceError("The payment attempt is no longer available.", 409);
  }

  let successful = false;
  let failed = false;
  if (payment.provider === "stripe") {
    const session = await getStripe().checkout.sessions.retrieve(providerReference);
    if (
      session.client_reference_id !== payment.id ||
      session.metadata?.registrationPaymentId !== payment.id ||
      session.metadata?.invitationId !== payment.invitationId
    ) {
      throw new PaymentServiceError("Stripe returned a mismatched checkout session.", 400);
    }
    if (
      session.amount_total !== payment.amountMinor ||
      session.currency?.toUpperCase() !== payment.currency
    ) {
      throw new PaymentServiceError("The Stripe checkout amount does not match this registration.", 400);
    }
    if (!payment.providerReference) {
      const saved = await saveRegistrationCheckout(payment.id, {
        providerReference,
        checkoutUrl: session.url,
      });
      if (!saved) throw new PaymentServiceError("The payment attempt is no longer available.", 409);
    }
    successful = session.payment_status === "paid";
    failed = session.status === "expired";
  } else {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(providerReference)}`,
      { headers: { Authorization: `Bearer ${getPaystackKey()}` } }
    );
    const payload: unknown = await response.json().catch(() => null);
    if (
      !response.ok ||
      !isRecord(payload) ||
      payload.status !== true ||
      !isRecord(payload.data)
    ) {
      throw new PaymentServiceError("Could not verify the Paystack transaction.");
    }
    const transaction = payload.data;
    if (
      transaction.reference !== providerReference ||
      transaction.amount !== payment.amountMinor ||
      transaction.currency !== payment.currency
    ) {
      throw new PaymentServiceError("The Paystack transaction details do not match this registration.", 400);
    }
    successful = transaction.status === "success";
    failed = transaction.status === "failed" || transaction.status === "abandoned";
  }

  if (successful) {
    const result = await completeRegistrationPayment({
      id: payment.id,
      providerReference,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    });
    if (result === "not_eligible") {
      throw new PaymentServiceError(
        "Payment was confirmed but registration needs administrator assistance. Please contact support.",
        409
      );
    }
    return { status: "paid", amountMinor: payment.amountMinor, currency: payment.currency };
  }
  if (failed) {
    await markRegistrationPaymentFailed(payment.id);
    return { status: "failed", amountMinor: payment.amountMinor, currency: payment.currency };
  }
  return { status: "pending", amountMinor: payment.amountMinor, currency: payment.currency };
}

export async function handlePaystackWebhook(rawBody: Buffer, signature: string | undefined) {
  const secret = getPaystackKey();
  if (!signature) throw new PaymentServiceError("Missing Paystack webhook signature.", 400);
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  let received: Buffer;
  try {
    received = Buffer.from(signature, "hex");
  } catch {
    throw new PaymentServiceError("Invalid Paystack webhook signature.", 400);
  }
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new PaymentServiceError("Invalid Paystack webhook signature.", 400);
  }
  let event: unknown;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new PaymentServiceError("Invalid Paystack webhook payload.", 400);
  }
  if (!isRecord(event) || event.event !== "charge.success" || !isRecord(event.data)) {
    return "ignored" as const;
  }
  const reference = event.data.reference;
  if (typeof reference !== "string") return "ignored" as const;
  const payment = await getRegistrationPaymentByReference(reference);
  if (!payment || payment.provider !== "paystack") return "ignored" as const;
  await verifyRegistrationPayment(payment.id, reference);
  return "processed" as const;
}

export async function handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
  if (!signature) throw new PaymentServiceError("Missing Stripe webhook signature.", 400);
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new PaymentServiceError("Stripe webhook verification is not configured.", 503);
  }
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    throw new PaymentServiceError("Invalid Stripe webhook signature.", 400);
  }
  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded" &&
    event.type !== "checkout.session.async_payment_failed"
  ) {
    return "ignored" as const;
  }
  const session = event.data.object;
  const paymentId = session.metadata?.registrationPaymentId;
  if (!paymentId) return "ignored" as const;
  const payment = await getRegistrationPayment(paymentId);
  if (
    !payment ||
    payment.provider !== "stripe" ||
    (payment.providerReference !== null && payment.providerReference !== session.id) ||
    session.metadata?.invitationId !== payment.invitationId ||
    session.amount_total !== payment.amountMinor ||
    session.currency?.toUpperCase() !== payment.currency
  ) {
    return "ignored" as const;
  }
  if (!payment.providerReference) {
    const saved = await saveRegistrationCheckout(payment.id, {
      providerReference: session.id,
      checkoutUrl: session.url,
    });
    if (!saved) throw new PaymentServiceError("The payment attempt is no longer available.", 409);
  }
  if (event.type === "checkout.session.async_payment_failed") {
    await markRegistrationPaymentFailed(payment.id);
    return "processed" as const;
  }
  await verifyRegistrationPayment(payment.id, session.id);
  return "processed" as const;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
