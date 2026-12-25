CREATE TYPE "public"."listing_report_reason" AS ENUM('banned', 'scam', 'misleading', 'offensive');--> statement-breakpoint
CREATE TABLE "listing_reports" (
	"listing_id" uuid NOT NULL,
	"reporter_id" uuid NOT NULL,
	"reason" "listing_report_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_reports_listing_id_reporter_id_pk" PRIMARY KEY("listing_id","reporter_id")
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "visits_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "pay_amount" numeric(20, 7);--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "claimed_by" uuid;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "payer_address" text;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "unlinked_counterparties" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD COLUMN "unconfirmed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "payout_address" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "record_public_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_team" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "intents_wallet" ON "intents" USING btree ("seller_wallet","expires_at");--> statement-breakpoint
CREATE INDEX "trades_buyer_wallet" ON "trades" USING btree ("buyer_wallet");