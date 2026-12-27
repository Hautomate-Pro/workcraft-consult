import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  auditEvents,
  getDb,
  groupDeliverables,
  memberships,
  portfolioEntries,
  portfolios,
  projectGroups,
  projectSubmissions,
  users,
} from "../db";

export type Visibility = "private" | "unlisted" | "public";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "José  Álvarez-Smith" -> "jose-alvarez-smith". Never empty. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "learner";
}

export const SLUG_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const newShareKey = () => randomBytes(12).toString("hex");

async function uniqueSlug(base: string): Promise<string> {
  for (let n = 1; n < 500; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const [taken] = await getDb().select({ id: portfolios.id }).from(portfolios).where(eq(portfolios.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Every learner has a portfolio from their first visit. It starts private. */
export async function ensurePortfolio(learnerId: string, fullName: string) {
  const db = getDb();
  const [existing] = await db.select().from(portfolios).where(eq(portfolios.learnerId, learnerId)).limit(1);
  if (existing) return existing;
  const slug = await uniqueSlug(slugify(fullName));
  const [created] = await db
    .insert(portfolios)
    .values({ learnerId, slug, shareKey: newShareKey() })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  // Lost a race (double click, two tabs) or the slug was just taken: read what exists, else retry once.
  const [again] = await db.select().from(portfolios).where(eq(portfolios.learnerId, learnerId)).limit(1);
  if (again) return again;
  const [retry] = await db
    .insert(portfolios)
    .values({ learnerId, slug: await uniqueSlug(slugify(fullName)), shareKey: newShareKey() })
    .returning();
  return retry;
}

export async function updateProfile(
  learnerId: string,
  input: { headline: string | null; summary: string | null; skills: string[]; tools: string[] }
) {
  const [row] = await getDb()
    .update(portfolios)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(portfolios.learnerId, learnerId))
    .returning();
  if (row) {
    await getDb().insert(auditEvents).values({ actorId: learnerId, action: "portfolio.profile_updated", entityType: "portfolio", entityId: row.id });
  }
  return row ?? null;
}

export async function updateVisibility(
  learnerId: string,
  input: { visibility: Visibility; slug?: string }
): Promise<{ portfolio: typeof portfolios.$inferSelect } | { error: "slug_taken" | "missing" }> {
  const db = getDb();
  const [current] = await db.select().from(portfolios).where(eq(portfolios.learnerId, learnerId)).limit(1);
  if (!current) return { error: "missing" };
  const slug = input.slug && input.slug !== current.slug ? input.slug : current.slug;
  if (slug !== current.slug) {
    const [taken] = await db.select({ id: portfolios.id }).from(portfolios).where(eq(portfolios.slug, slug)).limit(1);
    if (taken) return { error: "slug_taken" };
  }
  try {
    const [row] = await db
      .update(portfolios)
      .set({ visibility: input.visibility, slug, updatedAt: new Date() })
      .where(eq(portfolios.learnerId, learnerId))
      .returning();
    await db.insert(auditEvents).values({
      actorId: learnerId,
      action: "portfolio.visibility_changed",
      entityType: "portfolio",
      entityId: row.id,
      metadata: { from: current.visibility, to: input.visibility, slugChanged: slug !== current.slug },
    });
    return { portfolio: row };
  } catch {
    return { error: "slug_taken" };
  }
}

export async function regenerateShareKey(learnerId: string) {
  const [row] = await getDb()
    .update(portfolios)
    .set({ shareKey: newShareKey(), updatedAt: new Date() })
    .where(eq(portfolios.learnerId, learnerId))
    .returning();
  if (row) {
    await getDb().insert(auditEvents).values({ actorId: learnerId, action: "portfolio.share_key_regenerated", entityType: "portfolio", entityId: row.id });
  }
  return row ?? null;
}

type WorkItem = {
  kind: "individual" | "group";
  id: string;
  title: string;
  summary: string;
  url: string;
  approvedAt: Date | null;
  groupName: string | null;
  entry: { reflection: string; evidenceUrl: string | null; isPublic: boolean } | null;
};

/** Everything this learner could put in their portfolio: approved own work and accepted group deliverables. */
export async function listEligibleWork(learnerId: string): Promise<WorkItem[]> {
  const db = getDb();
  const individual = await db
    .select({
      id: projectSubmissions.id,
      title: projectSubmissions.title,
      summary: projectSubmissions.summary,
      url: projectSubmissions.url,
      approvedAt: projectSubmissions.reviewedAt,
      reflection: portfolioEntries.reflection,
      evidenceUrl: portfolioEntries.evidenceUrl,
      isPublic: portfolioEntries.isPublic,
      entryId: portfolioEntries.id,
    })
    .from(projectSubmissions)
    .leftJoin(portfolioEntries, eq(portfolioEntries.submissionId, projectSubmissions.id))
    .where(and(eq(projectSubmissions.learnerId, learnerId), eq(projectSubmissions.status, "approved")))
    .orderBy(desc(projectSubmissions.reviewedAt));

  const groupIds = (
    await db
      .select({ projectGroupId: memberships.projectGroupId })
      .from(memberships)
      .where(and(eq(memberships.userId, learnerId), eq(memberships.role, "learner"), sql`${memberships.projectGroupId} is not null`))
  )
    .map((row) => row.projectGroupId)
    .filter((id): id is string => id !== null);

  const group = groupIds.length
    ? await db
        .select({
          id: groupDeliverables.id,
          title: groupDeliverables.title,
          summary: groupDeliverables.summary,
          url: groupDeliverables.url,
          approvedAt: groupDeliverables.reviewedAt,
          groupName: projectGroups.name,
          reflection: portfolioEntries.reflection,
          evidenceUrl: portfolioEntries.evidenceUrl,
          isPublic: portfolioEntries.isPublic,
          entryId: portfolioEntries.id,
        })
        .from(groupDeliverables)
        .innerJoin(projectGroups, eq(projectGroups.id, groupDeliverables.projectGroupId))
        .leftJoin(
          portfolioEntries,
          and(eq(portfolioEntries.deliverableId, groupDeliverables.id), eq(portfolioEntries.learnerId, learnerId))
        )
        .where(and(inArray(groupDeliverables.projectGroupId, groupIds), eq(groupDeliverables.status, "accepted")))
        .orderBy(desc(groupDeliverables.reviewedAt))
    : [];

  const toEntry = (r: { entryId: string | null; reflection: string | null; evidenceUrl: string | null; isPublic: boolean | null }) =>
    r.entryId && r.reflection !== null ? { reflection: r.reflection, evidenceUrl: r.evidenceUrl, isPublic: Boolean(r.isPublic) } : null;

  return [
    ...individual.map((r) => ({ kind: "individual" as const, id: r.id, title: r.title, summary: r.summary, url: r.url, approvedAt: r.approvedAt, groupName: null, entry: toEntry(r) })),
    ...group.map((r) => ({ kind: "group" as const, id: r.id, title: r.title, summary: r.summary, url: r.url, approvedAt: r.approvedAt, groupName: r.groupName, entry: toEntry(r) })),
  ];
}

export async function saveWorkEntry(input: {
  learnerId: string;
  kind: "individual" | "group";
  id: string;
  reflection: string;
  evidenceUrl: string | null;
  isPublic: boolean;
}): Promise<{ ok: true } | { ok: false; reason: "not_eligible" }> {
  const eligible = (await listEligibleWork(input.learnerId)).some((w) => w.kind === input.kind && w.id === input.id);
  if (!eligible) return { ok: false, reason: "not_eligible" };
  const db = getDb();
  const values = {
    learnerId: input.learnerId,
    reflection: input.reflection,
    evidenceUrl: input.evidenceUrl,
    isPublic: input.isPublic,
    updatedAt: new Date(),
  };
  const [entry] =
    input.kind === "individual"
      ? await db
          .insert(portfolioEntries)
          .values({ ...values, submissionId: input.id })
          .onConflictDoUpdate({
            target: portfolioEntries.submissionId,
            set: { reflection: values.reflection, evidenceUrl: values.evidenceUrl, isPublic: values.isPublic, updatedAt: values.updatedAt },
          })
          .returning()
      : await db
          .insert(portfolioEntries)
          .values({ ...values, deliverableId: input.id })
          .onConflictDoUpdate({
            target: [portfolioEntries.learnerId, portfolioEntries.deliverableId],
            set: { reflection: values.reflection, evidenceUrl: values.evidenceUrl, isPublic: values.isPublic, updatedAt: values.updatedAt },
          })
          .returning();
  await db.insert(auditEvents).values({
    actorId: input.learnerId,
    action: "portfolio_entry.updated",
    entityType: "portfolio_entry",
    entityId: entry.id,
    metadata: { kind: input.kind, sourceId: input.id, isPublic: input.isPublic },
  });
  return { ok: true };
}

type PublicEntry = {
  kind: "individual" | "group";
  title: string;
  summary: string;
  projectUrl: string;
  reflection: string;
  evidenceUrl: string | null;
  approvedAt: Date | null;
  groupName: string | null;
};

export async function listPublicEntries(learnerId: string): Promise<PublicEntry[]> {
  const db = getDb();
  const individual = await db
    .select({
      title: projectSubmissions.title,
      summary: projectSubmissions.summary,
      projectUrl: projectSubmissions.url,
      reflection: portfolioEntries.reflection,
      evidenceUrl: portfolioEntries.evidenceUrl,
      approvedAt: projectSubmissions.reviewedAt,
      updatedAt: portfolioEntries.updatedAt,
    })
    .from(portfolioEntries)
    .innerJoin(projectSubmissions, eq(portfolioEntries.submissionId, projectSubmissions.id))
    .where(and(eq(portfolioEntries.learnerId, learnerId), eq(portfolioEntries.isPublic, true), eq(projectSubmissions.status, "approved")));
  const group = await db
    .select({
      title: groupDeliverables.title,
      summary: groupDeliverables.summary,
      projectUrl: groupDeliverables.url,
      reflection: portfolioEntries.reflection,
      evidenceUrl: portfolioEntries.evidenceUrl,
      approvedAt: groupDeliverables.reviewedAt,
      groupName: projectGroups.name,
      updatedAt: portfolioEntries.updatedAt,
    })
    .from(portfolioEntries)
    .innerJoin(groupDeliverables, eq(portfolioEntries.deliverableId, groupDeliverables.id))
    .innerJoin(projectGroups, eq(projectGroups.id, groupDeliverables.projectGroupId))
    .where(and(eq(portfolioEntries.learnerId, learnerId), eq(portfolioEntries.isPublic, true), eq(groupDeliverables.status, "accepted")));
  return [
    ...individual.map((r) => ({ ...r, kind: "individual" as const, groupName: null })),
    ...group.map((r) => ({ ...r, kind: "group" as const })),
  ]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(({ updatedAt: _u, ...rest }) => rest);
}

const sameKey = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Resolves a public address. `ref` is a slug, or a learner id from links shared before slugs existed.
 * Returns null for anything the viewer must not see (private, wrong key, inactive) so all of those look alike.
 */
export async function getPublicPortfolio(ref: string, key: string | undefined) {
  const db = getDb();
  const [row] = await db
    .select({
      portfolio: portfolios,
      learnerName: users.fullName,
      accountState: users.accountState,
    })
    .from(portfolios)
    .innerJoin(users, eq(users.id, portfolios.learnerId))
    .where(UUID.test(ref) ? eq(portfolios.learnerId, ref) : eq(portfolios.slug, ref.toLowerCase()))
    .limit(1);
  if (!row || row.accountState !== "active") return null;
  const { portfolio } = row;
  if (portfolio.visibility === "private") return null;
  if (portfolio.visibility === "unlisted" && !(key && sameKey(key, portfolio.shareKey))) return null;
  const entries = await listPublicEntries(portfolio.learnerId);
  return {
    slug: portfolio.slug,
    learnerName: row.learnerName,
    headline: portfolio.headline,
    summary: portfolio.summary,
    skills: portfolio.skills,
    tools: portfolio.tools,
    entries,
  };
}

export async function exportPortfolio(learnerId: string) {
  const [portfolio] = await getDb().select().from(portfolios).where(eq(portfolios.learnerId, learnerId)).limit(1);
  const [user] = await getDb().select({ fullName: users.fullName, email: users.email }).from(users).where(eq(users.id, learnerId)).limit(1);
  return {
    exportedAt: new Date().toISOString(),
    learner: user ?? null,
    profile: portfolio
      ? { slug: portfolio.slug, visibility: portfolio.visibility, headline: portfolio.headline, summary: portfolio.summary, skills: portfolio.skills, tools: portfolio.tools }
      : null,
    evidence: await listEligibleWork(learnerId),
  };
}

export async function getOwnerPortfolio(learnerId: string, fullName: string) {
  const portfolio = await ensurePortfolio(learnerId, fullName);
  return { portfolio, work: await listEligibleWork(learnerId) };
}
