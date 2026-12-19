import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../repositories/notification.repository";
import { maybeRunReminders } from "../services/reminder.service";

export async function getNotifications(_req: Request, res: Response, next: NextFunction) {
  try {
    // Deadline reminders run lazily (at most hourly) whenever someone checks notifications.
    await maybeRunReminders().catch((error) => console.error("Reminder sweep failed:", error));
    res.setHeader("Cache-Control", "no-store");
    res.json(await listNotifications(res.locals.user.id));
  } catch (error) {
    next(error);
  }
}

export async function readNotification(req: Request, res: Response, next: NextFunction) {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid notification." });
    return;
  }
  try {
    await markNotificationRead(res.locals.user.id, id.data);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function readAllNotifications(_req: Request, res: Response, next: NextFunction) {
  try {
    await markAllNotificationsRead(res.locals.user.id);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}
