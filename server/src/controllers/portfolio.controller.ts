import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  SLUG_RULE,
  exportPortfolio,
  getOwnerPortfolio,
  getPublicPortfolio,
  regenerateShareKey,
  saveWorkEntry,
  updateProfile,
  updateVisibility,
} from "../repositories/portfolio.repository";

const tag = z.string().trim().min(1).max(40);
const list = z
  .array(tag)
  .max(20)
  .transform((items) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

const profileBody = z.object({
  headline: z.string().trim().max(120).optional(),
  summary: z.string().trim().max(1500).optional(),
  skills: list.default([]),
  tools: list.default([]),
});

const visibilityBody = z.object({
  visibility: z.enum(["private", "unlisted", "public"]),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "The address must be at least 3 characters.")
    .max(40, "The address must be 40 characters or fewer.")
    .regex(SLUG_RULE, "Use lowercase letters, numbers and single hyphens only.")
    .optional(),
});

const entryBody = z.object({
  reflection: z.string().trim().min(1).max(5000),
  evidenceUrl: z
    .string()
    .url()
    .max(2048)
    .refine((value) => /^https?:\/\//i.test(value))
    .optional(),
  isPublic: z.boolean(),
});

const view = (p: Awaited<ReturnType<typeof getOwnerPortfolio>>["portfolio"]) => ({
  slug: p.slug,
  visibility: p.visibility,
  shareKey: p.shareKey,
  headline: p.headline,
  summary: p.summary,
  skills: p.skills,
  tools: p.tools,
});

function requireLearner(res: Response): boolean {
  if (res.locals.user?.role !== "learner") {
    res.status(403).json({ error: "Portfolios belong to learners." });
    return false;
  }
  return true;
}

export async function publicPortfolio(req: Request, res: Response, next: NextFunction) {
  const ref = z.string().trim().min(1).max(80).safeParse(req.params.ref);
  const key = typeof req.query.key === "string" ? req.query.key.slice(0, 64) : undefined;
  try {
    const portfolio = ref.success ? await getPublicPortfolio(ref.data, key) : null;
    res.setHeader("Cache-Control", "no-store");
    if (!portfolio) {
      // Private, wrong key, unknown and inactive all look the same on purpose.
      res.status(404).json({ error: "This portfolio is not available." });
      return;
    }
    res.json({ portfolio });
  } catch (error) {
    next(error);
  }
}

export async function myPortfolio(_req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  try {
    const { portfolio, work } = await getOwnerPortfolio(res.locals.user.id, res.locals.user.fullName);
    res.setHeader("Cache-Control", "no-store");
    res.json({ portfolio: view(portfolio), learnerName: res.locals.user.fullName, work });
  } catch (error) {
    next(error);
  }
}

export async function saveProfile(req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  const parsed = profileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Check the profile: headline up to 120 characters, summary up to 1500, up to 20 skills and tools." });
    return;
  }
  try {
    await getOwnerPortfolio(res.locals.user.id, res.locals.user.fullName);
    const row = await updateProfile(res.locals.user.id, {
      headline: parsed.data.headline || null,
      summary: parsed.data.summary || null,
      skills: parsed.data.skills,
      tools: parsed.data.tools,
    });
    res.json({ portfolio: row ? view(row) : null });
  } catch (error) {
    next(error);
  }
}

export async function saveVisibility(req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  const parsed = visibilityBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Choose private, unlisted or public." });
    return;
  }
  try {
    await getOwnerPortfolio(res.locals.user.id, res.locals.user.fullName);
    const result = await updateVisibility(res.locals.user.id, parsed.data);
    if ("error" in result) {
      res.status(result.error === "slug_taken" ? 409 : 404).json({
        error: result.error === "slug_taken" ? "That address is already taken. Try another." : "Portfolio not found.",
      });
      return;
    }
    res.json({ portfolio: view(result.portfolio) });
  } catch (error) {
    next(error);
  }
}

export async function newShareKey(_req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  try {
    await getOwnerPortfolio(res.locals.user.id, res.locals.user.fullName);
    const row = await regenerateShareKey(res.locals.user.id);
    res.json({ portfolio: row ? view(row) : null });
  } catch (error) {
    next(error);
  }
}

export async function saveEntry(req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  const kind = z.enum(["individual", "group"]).safeParse(req.params.kind);
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = entryBody.safeParse(req.body);
  if (!kind.success || !id.success || !parsed.success) {
    res.status(400).json({ error: "Add a short reflection, and a valid https link if you include one." });
    return;
  }
  try {
    const result = await saveWorkEntry({
      learnerId: res.locals.user.id,
      kind: kind.data,
      id: id.data,
      reflection: parsed.data.reflection,
      evidenceUrl: parsed.data.evidenceUrl ?? null,
      isPublic: parsed.data.isPublic,
    });
    if (!result.ok) {
      res.status(404).json({ error: "That work is not available for your portfolio. Only approved or accepted work can be added." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

export async function downloadPortfolio(_req: Request, res: Response, next: NextFunction) {
  if (!requireLearner(res)) return;
  try {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", 'attachment; filename="workcraft-portfolio.json"');
    res.setHeader("Cache-Control", "no-store");
    res.send(JSON.stringify(await exportPortfolio(res.locals.user.id), null, 2));
  } catch (error) {
    next(error);
  }
}
