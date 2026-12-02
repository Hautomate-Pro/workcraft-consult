CREATE TYPE "public"."project_submission_status" AS ENUM('submitted', 'revision_requested', 'approved');--> statement-breakpoint
CREATE TABLE "project_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_group_id" uuid NOT NULL,
	"learner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"url" text NOT NULL,
	"status" "project_submission_status" DEFAULT 'submitted' NOT NULL,
	"reviewer_feedback" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "project_submission_group_learner_idx" ON "project_submissions" USING btree ("project_group_id","learner_id");