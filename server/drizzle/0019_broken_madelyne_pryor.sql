ALTER TABLE "learning_resources" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Backfill: number existing lessons per cohort in the order they were first added.
UPDATE "learning_resources" AS lr SET "sort_order" = r.rn * 10
FROM (
  SELECT "resource_key", ROW_NUMBER() OVER (PARTITION BY "cohort_id" ORDER BY MIN("created_at"), "resource_key") AS rn
  FROM "learning_resources"
  GROUP BY "resource_key", "cohort_id"
) AS r
WHERE lr."resource_key" = r."resource_key";
