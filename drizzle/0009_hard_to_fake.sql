ALTER TABLE "intents" ADD COLUMN "offered" jsonb;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "offer_refused" text;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "trail" text;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "trail_tx" text;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "trail_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "small_sales" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "returned_sales" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "trades_settled" ON "trades" USING btree ("settled_at");