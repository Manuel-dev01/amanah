CREATE TYPE "public"."buyer_stage" AS ENUM('seen', 'paying');--> statement-breakpoint
CREATE TYPE "public"."dispute_reason" AS ENUM('never_came', 'late', 'not_as_described', 'other');--> statement-breakpoint
ALTER TABLE "disputes" ADD COLUMN "reason" "dispute_reason" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "disputes" ADD COLUMN "responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "buyer_stage" "buyer_stage";--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "buyer_stage_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "buyer_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notify_payments" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notify_problems" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;