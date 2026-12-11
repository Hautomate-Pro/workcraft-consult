CREATE TYPE "public"."payment_currency" AS ENUM('NGN', 'GBP');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('paystack', 'stripe');--> statement-breakpoint
CREATE TYPE "public"."registration_payment_status" AS ENUM('pending', 'paid', 'failed');--> statement-breakpoint
CREATE TABLE "registration_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"provider_reference" text,
	"checkout_url" text,
	"amount_minor" integer NOT NULL,
	"currency" "payment_currency" NOT NULL,
	"status" "registration_payment_status" DEFAULT 'pending' NOT NULL,
	"full_name" text NOT NULL,
	"password_hash" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "account_invitations" ADD COLUMN "cohort_id" uuid;--> statement-breakpoint
ALTER TABLE "account_invitations" ADD COLUMN "payment_provider" "payment_provider";--> statement-breakpoint
ALTER TABLE "account_invitations" ADD COLUMN "currency" "payment_currency";--> statement-breakpoint
ALTER TABLE "account_invitations" ADD COLUMN "amount_minor" integer;--> statement-breakpoint
ALTER TABLE "cohorts" ADD COLUMN "payment_provider" "payment_provider";--> statement-breakpoint
ALTER TABLE "cohorts" ADD COLUMN "currency" "payment_currency";--> statement-breakpoint
ALTER TABLE "cohorts" ADD COLUMN "tuition_amount_minor" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "registration_payment_provider_reference_idx" ON "registration_payments" USING btree ("provider_reference") WHERE "registration_payments"."provider_reference" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "registration_payment_pending_invitation_idx" ON "registration_payments" USING btree ("invitation_id") WHERE "registration_payments"."status" = 'pending';