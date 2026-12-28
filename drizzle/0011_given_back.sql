ALTER TABLE "trades" ADD COLUMN "give_back_amount" numeric(20, 7);--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "give_back_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "give_back_ok" boolean;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "given_back_tx" text;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "given_back_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "problems_given_back" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_given_back_tx_unique" UNIQUE("given_back_tx");