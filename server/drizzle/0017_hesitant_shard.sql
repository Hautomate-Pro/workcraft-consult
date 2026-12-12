CREATE TYPE "public"."learning_storage_provider" AS ENUM('cloudinary', 'r2');--> statement-breakpoint
ALTER TABLE "learning_resource_uploads" ADD COLUMN "storage_provider" "learning_storage_provider";--> statement-breakpoint
ALTER TABLE "learning_resource_uploads" ADD COLUMN "storage_resource_type" text;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "storage_provider" "learning_storage_provider";--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "storage_resource_type" text;