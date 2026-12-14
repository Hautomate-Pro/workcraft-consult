import type { NextFunction, Request, Response } from "express";
import { hash } from "bcryptjs";
import { findInvitation } from "../repositories/invitation.repository";
import {
  consumeResetToken,
  findResettableUser,
  issueResetToken,
  setPasswordHash,
} from "../repositories/password-reset.repository";
import { sendPasswordChangedEmail, sendPasswordResetEmail } from "../services/email.service";
import {
  authenticate,
  COOKIE_NAME,
  cookieOptions,
  signSession,
} from "../services/auth.service";
import { forgotPasswordSchema, loginSchema, resetPasswordSchema } from "../types/schemas";
import { parseBody } from "../utils/http";

export function register(_req: Request, res: Response) {
  res.status(410).json({
    error: "Direct registration is disabled. Use a valid learner invitation to complete registration and payment.",
  });
}

export async function getInvitation(req: Request, res: Response, next: NextFunction) {
  const token = req.params.token;
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    res.status(404).json({ error: "Invitation not found or no longer available." });
    return;
  }
  try {
    const invitation = await findInvitation(token);
    if (!invitation) {
      res.status(404).json({ error: "Invitation not found or no longer available." });
      return;
    }
    res.json({ invitation });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  const data = parseBody(loginSchema, req, res);
  if (!data) return;
  try {
    const user = await authenticate(data.email, data.password);
    if (!user) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    res.cookie(COOKIE_NAME, signSession(user), cookieOptions);
    res.json({ ok: true, user });
  } catch (err) {
    next(err);
  }
}

export function logout(_req: Request, res: Response) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
}

export function me(_req: Request, res: Response) {
  res.json({ user: res.locals.user });
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  const data = parseBody(forgotPasswordSchema, req, res);
  if (!data) return;
  try {
    const user = await findResettableUser(data.email);
    if (user) {
      const token = await issueResetToken(user.id);
      try {
        await sendPasswordResetEmail({ email: user.email, fullName: user.fullName, token });
      } catch (err) {
        console.error("Password reset email failed.", err);
      }
    }
    // Same answer whether or not the email exists, so this cannot be used to find accounts.
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  const data = parseBody(resetPasswordSchema, req, res);
  if (!data) return;
  try {
    const user = await consumeResetToken(data.token);
    if (!user) {
      res.status(400).json({ error: "This reset link is invalid or has expired. Please request a new one." });
      return;
    }
    await setPasswordHash(user.id, await hash(data.password, 12));
    try {
      await sendPasswordChangedEmail({ email: user.email, fullName: user.fullName });
    } catch (err) {
      console.error("Password changed email failed.", err);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
