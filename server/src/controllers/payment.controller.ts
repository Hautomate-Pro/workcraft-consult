import type { NextFunction, Request, Response } from "express";
import { hash } from "bcryptjs";
import { z } from "zod";
import { findInvitation } from "../repositories/invitation.repository";
import {
  createRegistrationPayment,
  getPendingRegistrationPayment,
  updatePendingRegistrationPayment,
} from "../repositories/registration-payment.repository";
import {
  createRegistrationCheckout,
  handlePaystackWebhook,
  handleStripeWebhook,
  PaymentServiceError,
  verifyRegistrationPayment,
} from "../services/payment.service";
import { registrationSchema } from "../types/schemas";

const checkoutBody = registrationSchema.extend({
  invitationToken: z.string().regex(/^[a-f0-9]{64}$/i),
});
const verifyBody = z.object({
  providerReference: z.string().min(1).max(200).optional(),
  checkoutSessionId: z.string().min(1).max(200).optional(),
});
const paymentIdParam = z.string().uuid();

export async function postRegistrationCheckout(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = checkoutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Provide valid registration details." });
    return;
  }
  try {
    const invitation = await findInvitation(parsed.data.invitationToken);
    if (
      !invitation ||
      invitation.email !== parsed.data.email ||
      !invitation.cohortId ||
      !invitation.cohortName ||
      !invitation.courseTitle ||
      (invitation.paymentProvider !== "paystack" && invitation.paymentProvider !== "stripe") ||
      (invitation.currency !== "NGN" && invitation.currency !== "GBP") ||
      invitation.amountMinor === null ||
      invitation.amountMinor < 1
    ) {
      res.status(400).json({
        error: "This invitation is invalid, expired, already used, or does not match your email.",
      });
      return;
    }

    const passwordHash = await hash(parsed.data.password, 12);
    let payment = await getPendingRegistrationPayment(invitation.id);
    let startNewAttempt = !payment;
    if (payment) {
      if (payment.checkoutUrl) {
        const verification = await verifyRegistrationPayment(payment.id);
        if (verification.status === "pending") {
          res.json({ paymentId: payment.id, checkoutUrl: payment.checkoutUrl });
          return;
        }
        if (verification.status === "paid") {
          res.status(409).json({ error: "This registration payment has already been completed." });
          return;
        }
        startNewAttempt = true;
      }
    }
    if (payment && !startNewAttempt) {
      payment = await updatePendingRegistrationPayment(payment.id, {
        fullName: parsed.data.fullName,
        passwordHash,
      });
      if (!payment) {
        res.status(409).json({ error: "This payment attempt is no longer available. Reload the invitation and try again." });
        return;
      }
    } else {
      payment = await createRegistrationPayment({
        invitationId: invitation.id,
        provider: invitation.paymentProvider,
        amountMinor: invitation.amountMinor,
        currency: invitation.currency,
        fullName: parsed.data.fullName,
        passwordHash,
      });
      if (!payment) {
        res.status(409).json({ error: "A payment attempt is already in progress. Please retry shortly." });
        return;
      }
    }

    const checkout = await createRegistrationCheckout({
      paymentId: payment.id,
      invitationId: invitation.id,
      invitationToken: parsed.data.invitationToken,
      email: invitation.email,
      courseTitle: invitation.courseTitle,
      cohortName: invitation.cohortName,
      provider: invitation.paymentProvider,
      currency: invitation.currency,
      amountMinor: invitation.amountMinor,
    });
    res.json(checkout);
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function postVerifyRegistrationPayment(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const id = paymentIdParam.safeParse(req.params.paymentId);
  const body = verifyBody.safeParse(req.body ?? {});
  if (!id.success || !body.success) {
    res.status(400).json({ error: "A valid payment and provider reference are required." });
    return;
  }
  try {
    const reference = body.data.providerReference ?? body.data.checkoutSessionId;
    res.json(await verifyRegistrationPayment(id.data, reference));
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function postPaystackWebhook(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: "Expected a raw Paystack webhook body." });
    return;
  }
  try {
    const result = await handlePaystackWebhook(
      req.body,
      req.header("x-paystack-signature")
    );
    res.json({ received: true, result });
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export async function postStripeWebhook(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: "Expected a raw Stripe webhook body." });
    return;
  }
  try {
    const result = await handleStripeWebhook(
      req.body,
      req.header("stripe-signature")
    );
    res.json({ received: true, result });
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    next(error);
  }
}
