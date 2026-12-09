CREATE TYPE "public"."group_deliverable_status" AS ENUM('submitted', 'changes_requested', 'accepted');--> statement-breakpoint
CREATE TABLE "group_deliverable_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deliverable_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"url" text NOT NULL,
	"submitted_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "group_deliverables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_group_id" uuid NOT NULL,
	"milestone_id" uuid NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"url" text NOT NULL,
	"submitted_by" uuid NOT NULL,
	"status" "group_deliverable_status" DEFAULT 'submitted' NOT NULL,
	"reviewer_feedback" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "group_deliverable_version_idx" ON "group_deliverable_versions" USING btree ("deliverable_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "group_deliverable_group_milestone_idx" ON "group_deliverables" USING btree ("project_group_id","milestone_id");