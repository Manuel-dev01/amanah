ALTER TABLE "trades" ADD COLUMN "check_salt" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "checkable_at" timestamp with time zone;