CREATE TABLE "portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"share_key" text NOT NULL,
	"headline" text,
	"summary" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolios_learner_id_unique" UNIQUE("learner_id"),
	CONSTRAINT "portfolios_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "portfolio_entries" ALTER COLUMN "submission_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolio_entries" ADD COLUMN "deliverable_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_entries_learner_deliverable" ON "portfolio_entries" USING btree ("learner_id","deliverable_id");--> statement-breakpoint
ALTER TABLE "portfolio_entries" ADD CONSTRAINT "portfolio_entries_one_source" CHECK (("portfolio_entries"."submission_id" IS NOT NULL) <> ("portfolio_entries"."deliverable_id" IS NOT NULL));
--> statement-breakpoint
-- Keep existing shared links working: learners who already shared entries get a public portfolio.
INSERT INTO "portfolios" ("learner_id", "slug", "visibility", "share_key")
SELECT s.learner_id,
       CASE WHEN s.rn = 1 THEN s.base ELSE s.base || '-' || s.rn END,
       'public',
       substr(md5(random()::text || clock_timestamp()::text || s.learner_id::text), 1, 24)
FROM (
  SELECT x.learner_id, x.base, row_number() OVER (PARTITION BY x.base ORDER BY x.created_at) AS rn
  FROM (
    SELECT DISTINCT ON (pe.learner_id) pe.learner_id,
           COALESCE(NULLIF(trim(both '-' from lower(regexp_replace(u.full_name, '[^a-zA-Z0-9]+', '-', 'g'))), ''), 'learner') AS base,
           u.created_at
    FROM "portfolio_entries" pe
    JOIN "users" u ON u.id = pe.learner_id
    WHERE pe.is_public = true
  ) x
) s
ON CONFLICT ("slug") DO NOTHING;
