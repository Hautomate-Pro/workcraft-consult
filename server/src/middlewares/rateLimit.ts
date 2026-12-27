import rateLimit from "express-rate-limit";

const base = { standardHeaders: "draft-7" as const, legacyHeaders: false };

export const formLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: "Too many requests. Please try again in a few minutes." },
});

export const loginLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: "Too many sign-in attempts. Please try again in a few minutes." },
});

export const registrationLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { error: "Too many registration attempts. Please try again in a few minutes." },
});

export const paymentVerificationLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: { error: "Too many payment checks. Please try again in a few minutes." },
});

export const invitationLookupLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: { error: "Too many invitation checks. Please try again in a few minutes." },
});

export const passwordResetLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 8,
  message: { error: "Too many password reset attempts. Please try again in a few minutes." },
});

export const publicPortfolioLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  limit: 60,
  message: { error: "Too many requests. Please try again shortly." },
});
