ALTER TABLE "ratings" ADD COLUMN "praise" text[];--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "unanswered" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "praise" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "return_wallet" text;