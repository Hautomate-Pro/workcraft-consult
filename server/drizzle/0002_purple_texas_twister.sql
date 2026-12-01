CREATE TYPE "public"."resource_kind" AS ENUM('document', 'slides', 'template', 'recording', 'link');--> statement-breakpoint
CREATE TABLE "learning_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cohort_id" uuid NOT NULL,
	"class_group_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_key" uuid NOT NULL,
	"version" integer NOT NULL,
	"cohort_id" uuid NOT NULL,
	"class_group_id" uuid,
	"module" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"kind" "resource_kind" NOT NULL,
	"url" text NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"release_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"change_note" text,
	"author_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "learning_resource_version_idx" ON "learning_resources" USING btree ("resource_key","version");