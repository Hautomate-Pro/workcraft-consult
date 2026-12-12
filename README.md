# Workcraft Consult

Workcraft Consult is a full-stack consultancy and training website built with:

- React, Vite, and TypeScript
- Express and TypeScript
- PostgreSQL through Neon
- Drizzle ORM
- JWT cookie authentication
- Vercel deployment

## Local development

### Prerequisites

- Node.js 20 or newer
- npm
- A PostgreSQL database, such as Neon

### 1. Install dependencies

```powershell
npm install
```

### 2. Configure the environment

Create `.env` in the repository root:

```dotenv
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
DATABASE_URL=postgresql://...
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-password-at-least-12-characters
ADMIN_NAME=Administrator
RESEND_API_KEY=
RESEND_FROM_EMAIL=
```

Generate a JWT secret with PowerShell:

```powershell
-join ((1..48) | ForEach-Object { [char](Get-Random -Minimum 65 -Maximum 122) })
```

Do not commit `.env`. The repository already ignores it.

### 3. Apply the database migration

Generate and apply migrations if schema changes are made:

```powershell
npm run db:generate -w server
npm run db:migrate -w server
```

The migration command connects to the `DATABASE_URL` in the repository `.env`. Confirm it points to the intended database first; it applies every generated migration that is still pending.

For an existing database, use `db:migrate` only if its Drizzle migration history is established. If it was previously updated with `db:push` or manually run SQL, verify or baseline that history first; otherwise Drizzle may try to replay old migrations against tables that already exist.

Create or update the initial admin account:

```powershell
npm run db:seed-admin -w server
```

### 4. Start the application

```powershell
npm run dev
```

- Website: <http://localhost:5173>
- API: <http://localhost:4000>

The Vite development server proxies `/api` requests to the Express server.

## Course resources and learning progress

Instructors organize course resources with a module or week label, choose whether each resource is required, and publish it immediately or schedule its release. They can upload PDF, Office/OpenDocument, CSV/TXT, and common image files (up to 25 MB each), or add a hosted URL. Keep video recordings on a hosted service and share the link. Uploaded files are stored as private/authenticated Cloudinary assets; learners receive a time-limited download URL only after the resource is released and their active cohort/class-group membership is checked. Learners can mark each current resource version complete and undo that status. Instructors can expand each published resource to see completion by assigned learner. Completion is recorded per resource version.

### Configure Cloudinary course-file storage

Create a Cloudinary account and add these variables to the server's local `.env` file and the server's deployment environment. Never put the API secret in the client or source control:

```text
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

Uploads use backend-generated signatures and authenticated delivery; the API secret stays on the server. Download links expire after five minutes. A link can still be shared while it is valid. Cloudinary's stricter token-based URL access is a paid-plan feature.

The application accepts files up to 25 MB and tracks course-file storage up to 8 GB. Because uploads go directly from the browser to Cloudinary, the API verifies the actual uploaded size after the transfer and deletes oversized or mismatched files; an oversized transfer could temporarily consume Cloudinary usage before it is rejected. Cloudinary's free plan is $0 with no credit card required and includes 25 monthly credits shared across storage, delivery, and transformations (for example, 1 credit per GB of managed storage, per GB of image bandwidth, or per 1,000 transformations). Delivery traffic can use credits quickly, and the app's storage cap does not cap Cloudinary delivery or transformations. Monitor the [Cloudinary pricing and credit usage](https://cloudinary.com/pricing) in the Cloudinary console.

Course-file storage schema migrations `server/drizzle/0016_famous_la_nuit.sql` and `server/drizzle/0017_hesitant_shard.sql` have been generated but not applied. Confirm `DATABASE_URL` targets the intended Neon branch before applying them. The schema records the storage provider so a future migration to R2 can support mixed providers without invalidating existing Cloudinary files.

## Class sessions and attendance

Instructors can schedule sessions for their assigned class groups with a title, start/end time, and a meeting link or location. Session times are stored as absolute dates and displayed in each user's local timezone. Learners see upcoming sessions and any recorded attendance on their dashboard. After the session ends, assigned instructors can mark each active learner present, absent, or excused; an unmarked learner remains "Not marked." Changes are recorded in the audit history. Automated session reminder emails are not included yet.

## Learning announcements

Admins can publish announcements to an entire cohort or a class group. Instructors can publish to class groups they are assigned to. Published announcements appear in learners' dashboards immediately and trigger individual email notifications for active learners assigned to that audience. Mentioned learners receive a personal alert instead of the standard audience email, and see a "Mentioned you" badge in their dashboard. Mention selections are limited to active learners in the chosen audience. Recipient addresses are sent as separate messages.

## Cohort setup

Admins create a course and draft cohort, add class and project groups, assign active learners and instructors to the appropriate groups, then activate the cohort when it is ready to run. Cohorts move through draft, active, completed and archived states in order; each status change requires a reason and is recorded in the audit history.

## Learner tuition payments

Learner registration is invitation-only. Configure a cohort’s tuition and gateway before inviting learners: Paystack uses NGN for Nigerian cohorts, while Stripe uses GBP for UK cohorts. Invitations snapshot the cohort price and gateway when issued; changing a cohort’s price does not change invitations already sent.

Set these server environment variables before enabling checkout:

```text
PAYSTACK_SECRET_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

Use the gateway’s **test-mode** credentials for development. Configure Paystack’s webhook URL as `https://<api-domain>/api/payments/paystack/webhook` and Stripe’s as `https://<api-domain>/api/payments/stripe/webhook`; Stripe must send Checkout Session completion and asynchronous payment events. For local testing, forward webhook events to the corresponding local API endpoint using the gateway’s CLI or webhook tools. Keep all secret keys in server environment settings, never in the client or source control. `CLIENT_ORIGIN` must point to the deployed website so hosted checkout can return to registration.

The learner account is created only after the server verifies the transaction with the provider. Newly paid accounts remain pending administrator approval. The admin Invitations panel shows invitation and payment status.

Payment schema changes require a new migration. Generate and review it before applying it to the intended database; do not use `db:push` for production. Confirm `DATABASE_URL` points to the correct Neon branch before applying migrations.

## Project submissions and instructor review

Learners assigned to a project group can submit a shared deliverable for each instructor-created milestone. Each submission stores a title, written summary, and hosted project link; new versions preserve the previous links and summaries. Assigned instructors can request changes with feedback or accept the deliverable. Accepted deliverables are locked, and milestone deadlines close submissions. The platform stores links and summaries, not uploaded files. Existing individual project records remain available for portfolio evidence.

Group deliverables require the generated Drizzle migration `0012_misty_beast.sql`. Project submissions and group discussions also require their earlier migrations. Apply pending migrations to the intended database before deploying these features; verify the target Neon branch first.

Assigned learners and instructors can exchange text messages in their project group's discussion. Access is checked against active group membership, and each discussion shows the latest 100 messages. Group messages are emailed individually to active group members; selected personal mentions receive a distinct notification. Email delivery uses the existing Resend configuration. File sharing, threaded conversations, and real-time updates are not included yet.

## Learner portfolios

Learners can add a reflection and optional evidence link to an approved project submission. Portfolio entries are private by default. A learner can opt individual entries into their public portfolio; only approved entries and the learner's display name are shown there. The public page does not expose account email or instructor-only feedback. Disable sharing at any time from the learner dashboard.

Portfolio entries require the generated Drizzle migration that creates `portfolio_entries`. Apply pending migrations to the intended database before deploying this feature.

## Build and type-check

```powershell
npm run build
npm run build:server
npm run typecheck
```

## Deploy to Vercel

1. Push the repository to GitHub, GitLab, or Bitbucket.
2. Import the repository in Vercel.
3. Keep the repository root as the project root.
4. Add the following environment variables in Vercel:

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Usually leave unset; Vercel manages the port |
| `CLIENT_ORIGIN` | `https://your-domain.com` |
| `DATABASE_URL` | Production Neon PostgreSQL connection string |
| `JWT_SECRET` | A separate random secret with at least 32 characters |
| `ADMIN_EMAIL` | Initial admin email |
| `ADMIN_PASSWORD` | Initial admin password with at least 12 characters |
| `ADMIN_NAME` | Initial admin display name |
| `RESEND_API_KEY` | Resend API key for invitations, account status notifications, and announcement alerts |
| `RESEND_FROM_EMAIL` | Sender address on a domain verified in Resend |

Configure the variables for the Production environment. Redeploy after changing them.

Invitation, account status, and announcement emails use Resend. Account status notifications are sent when an account becomes active, suspended, or rejected; they do not include the administrator's internal reason. Announcement alerts go only to active learners assigned to the selected cohort or class group, with one message per recipient so email addresses aren't exposed to other learners. Resend's Free plan currently includes 3,000 transactional emails per month, with a 100-per-day limit; each announcement recipient counts toward that limit. Verify the sender domain in Resend before setting `RESEND_FROM_EMAIL`. If the Resend variables are not configured, admins can still copy and share invitation links manually, and the admin panel will tell them to notify affected users directly after an account status change.

The root `vercel.json` routes `/api/*` to the Express service and all other paths to the Vite client. Production database migrations and the admin seed should be run with the production `DATABASE_URL` before or during deployment.

## Custom domain

1. In Vercel, open **Project Settings > Domains**.
2. Add the apex domain, for example `workcraftconsult.com`, and optionally `www.workcraftconsult.com`.
3. Use the exact DNS records shown by Vercel.
4. Configure the apex domain and `www` as redirects according to the preferred canonical hostname.
5. Wait for DNS propagation and certificate issuance.
6. Set `CLIENT_ORIGIN` to the preferred public HTTPS origin and redeploy.
7. Test both the website and API:

```powershell
curl https://your-domain.com
curl https://your-domain.com/api/health
```

Do not guess DNS values or reuse Vercel DNS settings from another project; copy the records generated for this project.

## Database operations

The schema is defined in `server/src/db/schema.ts`. Drizzle migration files are stored in `server/drizzle`.

```powershell
npm run db:generate -w server
npm run db:migrate -w server
npm run db:push -w server
npm run db:studio -w server
npm run db:seed-admin -w server
```

Use `db:migrate` for a controlled migration workflow. Use `db:push` for local schema synchronization.

## Production checklist

- Use a unique JWT secret for production.
- Use a strong admin password and store credentials securely.
- Keep `.env` and database credentials out of source control.
- Configure `CLIENT_ORIGIN` as the exact public HTTPS domain.
- Ensure the domain redirect resolves to one canonical hostname.
- Confirm Neon migrations are applied.
- Verify login, registration, contact submission, and admin pages.
- Enable HTTPS and confirm Vercel SSL status.

## 