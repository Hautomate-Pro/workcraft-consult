CREATE TABLE "learning_resource_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"object_key" text NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"cohort_id" uuid NOT NULL,
	"class_group_id" uuid,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_resource_uploads_object_key_unique" UNIQUE("object_key")
);
--> statement-breakpoint
ALTER TABLE "learning_resources" ALTER COLUMN "url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "storage_key" text;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "content_type" text;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "size_bytes" integer;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "upload_session_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_resource_upload_session_idx" ON "learning_resources" USING btree ("upload_session_id") WHERE "learning_resources"."upload_session_id" is not null;