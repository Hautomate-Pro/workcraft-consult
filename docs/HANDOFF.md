# Workcraft Consult: project handoff

Read this first in any new session. It is the source of truth for how the project works and where it stands.
No secrets belong in this file (the repo is public): env var names only.

- Live: https://workcraftconsult.org (Vercel, Neon Postgres). Repo: `Hautomate-Pro/workcraft-consult`, branch `main`.
- Owner works on **Windows, VS Code, PowerShell**, applies code himself, and wants **concise replies**.

## How we work (important)
1. Deliver every change as a **git patch** against the latest `main`: `git diff --cached --binary > name.patch`, and verify it with `git apply --check` on a fresh clone. Never a zip.
2. Before sending: typecheck (`npx tsc --noEmit` in `client/` and `server/`), `npm run build -w client`, and run the e2e suites (below).
3. Tell him exactly how many files are **modified vs new**, and whether he must run `npm run db:migrate -w server`.
4. His apply routine (PowerShell, repo root): `git pull`, `git apply --check x.patch`, `git apply x.patch`, `Remove-Item x.patch`, migrate if needed, `git add -A; git commit -m "..."; git push`.
5. Do not commit `package-lock.json` changes caused by installing test tools (`git checkout package-lock.json`).

## Stack and layout
- `client/`: Vite 6, React 18, TypeScript strict, Tailwind v4, react-router v6, lucide-react. Pages in `src/pages`, shared UI in `src/components`, API calls in `src/lib/api.ts` (`request`/`postJson` helpers), auth in `src/lib/auth.tsx`, route guard `RequireAuth` (optional `role`).
- `server/`: Express 4, TypeScript (CommonJS), Drizzle ORM + **Neon HTTP driver**, zod, helmet, cookie session (`wc_session`, JWT). Layers: `routes/` -> `controllers/` -> `repositories/` (+ `services/` for email, payments, notifications, reminders, file storage).
- Tailwind tokens: `bg-bg bg-surface bg-surface-2 text-fg text-muted border-line bg-brand text-brand-fg text-accent text-bad text-ok`.
- Roles: `learner`, `instructor`, `admin`. Account states: `pending`, `active`, `suspended`, `rejected`. Membership roles: `learner`, `trainer`, `assessor`, `supervisor` (instructors reach project groups through memberships).
- Server guards: `requireAuth` (sets `res.locals.user` = id, email, fullName, role) and `requireRole("admin")`. **Every permission check is server-side**; group scoping uses membership queries, not the client.
- Audit: write to `audit_events` (actorId, action, entityType, entityId, reason, metadata) for privileged actions. Admin "Audit log" tab reads it.
- Notifications: `notifyUsers(ids, {type,title,body,link,refKey,refresh?})` in `services/notification.service.ts`; it never throws and dedupes on (user, type, refKey).
- Emails: `services/email.service.ts` via Resend; functions return a delivery status and must never break the main request.

## Database and migrations
- Schema: `server/src/db/schema.ts`. Latest migration: **0022** (portfolio).
- Create a migration: `DATABASE_URL=postgres://x:y@localhost/db npx drizzle-kit generate` (in `server/`), then append any backfill SQL after a `--> statement-breakpoint` line in the generated file. Apply with `npm run db:migrate -w server`. Current runs use migrations, not `db:push`.
- The Neon HTTP driver has **no transactions**: order multi-step writes so a failure midway leaves safe data (for example, create the new assignment before ending the old one).
- `drizzle-orm` is also installed at the repo root on purpose. Keep it.

## Environment variables (names only)
`DATABASE_URL`, `JWT_SECRET`, `CLIENT_ORIGIN` (= https://workcraftconsult.org), `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `PAYSTACK_SECRET_KEY` (NGN), `STRIPE_SECRET_KEY` (restricted key, Checkout Sessions write; GBP), `STRIPE_WEBHOOK_SECRET`, Cloudinary keys.
Webhooks: `/api/payments/paystack/webhook`, `/api/payments/stripe/webhook`.
Past gotcha: stray quotes or spaces pasted into a Vercel env value break the key (Paystack 401 "Format is Authorization Bearer [secret key]").
Deploy uses Vercel "services" (client + server) via root `vercel.json`.

## What is built (all in main)
Public site; invitation + paid registration (Paystack/Stripe) with admin approval; sessions and roles; password reset; cohorts, class groups, project groups, memberships; resources with versions and ordering (instructor "Lesson order" panel); TS-Academy-style **course player** `/learn/:cohortId`; class sessions and attendance; announcements; project milestones, group deliverables, group chat; **rubrics and gradebook** (`/gradebook`, private per-learner feedback); **notification bell** and lazy hourly deadline reminders; admin tabs: Users, Invitations (single and **bulk**), Cohorts & groups, **Manage cohorts** (edit, delete empty groups, roster, move members), Rubrics, **Audit log**, Payments; **portfolio** (`/my-portfolio`, public `/portfolio/:slug`, private / private-link / public, group evidence, JSON export).

## Decisions from the client (their guide + answers)
Enrolment is self-registration plus invitation, always admin-approved, revocable and restorable. Portfolio is private until the learner publishes and can be toggled any time. Assessment is configurable per programme. Communication is email notifications. Production domain is `workcraftconsult.org`.
**Undecided by the client:** retention policy, hosting region and backup approach, payments-related certificates and attendance scope.

## Not built yet (from the client's guide)
1. **Archive and six-month retention**: close a cohort, create a read-only archive of agreed deliverables, then a retention review with **admin approval before any deletion** (never silent), backups first, legal holds, logs. Exclude chat history and temporary files. Portfolios are learner-controlled; decide whether published evidence survives cohort deletion.
2. Admin **MFA**. 3. **Upload malware scanning**. 4. **Reports** and platform health view. 5. Backup/restore tests. 6. Accessibility review. 7. Certificates (undecided).

Smaller follow-ups: notify on newly published resources; notification preferences; unscored milestones in the gradebook; rubrics for individual (non-group) submissions; show the rubric to learners before submitting; a scheduled job for reminders (today they run lazily at most hourly when anyone loads notifications); learner account closure; PDF portfolio export; admin moderation of portfolios.

## Testing: in-memory Postgres harness
`server/e2e/` runs the real app and real migrations against PGlite. See `server/e2e/README.md`. Existing suites: `portfolio.e2e.ts`, `migrations.e2e.ts`. Write a new suite for each feature by copying `portfolio.e2e.ts` (sign in as each role, test permissions and edge cases, not only the happy path).

## First things to do in a new session
1. `git clone` / `git pull` and read this file.
2. Ask the owner to confirm migration **0022 has been applied** to the production database (`npm run db:migrate -w server`).
3. Ask which backlog item to start; default suggestion is the archive and retention workflow.
