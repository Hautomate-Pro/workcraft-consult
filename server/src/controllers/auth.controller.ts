import type { NextFunction, Request, Response } from "express";
import { hash } from "bcryptjs";
import { getDb, users } from "../db";
import { findInvitation, registerInvitedUser } from "../repositories/invitation.repository";
import {
  authenticate,
  COOKIE_NAME,
  cookieOptions,
  signSession,
} from "../services/auth.service";
import { loginSchema, registrationSchema } from "../types/schemas";
import { parseBody } from "../utils/http";

export async function register(req: Request, res: Response, next: NextFunction) {
  const data = parseBody(registrationSchema, req, res);
  if (!data) return;
  try {
    const passwordHash = await hash(data.password, 12);
    if (data.invitationToken) {
      const created = await registerInvitedUser({
        token: data.invitationToken,
        email: data.email,
        fullName: data.fullName,
        passwordHash,
      });
      if (!created) {
        res.status(400).json({
          error: "This invitation is invalid, expired, already used, or does not match your email.",
        });
        return;
      }
    } else {
      await getDb()
        .insert(users)
        .values({
          fullName: data.fullName,
          email: data.email,
          passwordHash,
        })
        .onConflictDoNothing({ target: users.email });
    }
    res.status(202).json({ ok: true });
  } catch (err) {
    next(err);
  }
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