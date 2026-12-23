CREATE TYPE "public"."dispute_resolution" AS ENUM('for_opener', 'against_opener', 'mutual', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."dispute_status" AS ENUM('open', 'reviewing', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."intent_status" AS ENUM('open', 'paid', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pi_network" AS ENUM('testnet', 'mainnet');--> statement-breakpoint
CREATE TYPE "public"."pay_path" AS ENUM('A', 'B');--> statement-breakpoint
CREATE TYPE "public"."rating_value" AS ENUM('good', 'problem');--> statement-breakpoint
CREATE TYPE "public"."scam_verdict" AS ENUM('safe', 'caution', 'likely_scam');--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_id" uuid NOT NULL,
	"opened_by" uuid NOT NULL,
	"status" "dispute_status" DEFAULT 'open' NOT NULL,
	"opener_statement" text NOT NULL,
	"responder_statement" text,
	"ai_summary" jsonb,
	"proposal" "dispute_resolution",
	"opener_accepts" boolean,
	"responder_accepts" boolean,
	"resolution" "dispute_resolution",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "disputes_trade_id_unique" UNIQUE("trade_id")
);
--> statement-breakpoint
CREATE TABLE "intents" (
	"id" text PRIMARY KEY NOT NULL,
	"short_code" text NOT NULL,
	"network" "pi_network" NOT NULL,
	"seller_id" uuid NOT NULL,
	"seller_wallet" text NOT NULL,
	"amount" numeric(20, 7) NOT NULL,
	"item" text,
	"status" "intent_status" DEFAULT 'open' NOT NULL,
	"path" "pay_path",
	"underpaid_amount" numeric(20, 7),
	"created_via" text DEFAULT 'app' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intents_short_code_unique" UNIQUE("short_code")
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"price" numeric(20, 7) NOT NULL,
	"photo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pro_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pi_payment_id" text NOT NULL,
	"amount" numeric(20, 7) NOT NULL,
	"status" text NOT NULL,
	"network" "pi_network" NOT NULL,
	"txid" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pro_payments_pi_payment_id_unique" UNIQUE("pi_payment_id")
);
--> statement-breakpoint
CREATE TABLE "ratings" (
	"trade_id" uuid NOT NULL,
	"rater_id" uuid NOT NULL,
	"value" "rating_value" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ratings_trade_id_rater_id_pk" PRIMARY KEY("trade_id","rater_id")
);
--> statement-breakpoint
CREATE TABLE "scam_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"content_hash" text NOT NULL,
	"verdict" "scam_verdict" NOT NULL,
	"reasons" jsonb NOT NULL,
	"next_step" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spike_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" text NOT NULL,
	"spike" text NOT NULL,
	"step" text NOT NULL,
	"outcome" text NOT NULL,
	"duration_ms" integer NOT NULL,
	"network" "pi_network" NOT NULL,
	"device" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" text NOT NULL,
	"network" "pi_network" NOT NULL,
	"buyer_id" uuid,
	"buyer_wallet" text NOT NULL,
	"seller_id" uuid NOT NULL,
	"amount" numeric(20, 7) NOT NULL,
	"tx_hash" text NOT NULL,
	"ledger" integer,
	"memo" text NOT NULL,
	"settled_at" timestamp with time zone NOT NULL,
	"both_verified" boolean NOT NULL,
	CONSTRAINT "trades_intent_id_unique" UNIQUE("intent_id"),
	CONSTRAINT "trades_tx_hash_unique" UNIQUE("tx_hash")
);
--> statement-breakpoint
CREATE TABLE "trust_scores" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"score" real NOT NULL,
	"independent_counterparties" integer NOT NULL,
	"settled_trades" integer NOT NULL,
	"cities" integer NOT NULL,
	"days_active" integer NOT NULL,
	"problems" integer NOT NULL,
	"explanation" text NOT NULL,
	"network_rank" real,
	"flags" jsonb NOT NULL,
	"computed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pi_uid" text NOT NULL,
	"username" text NOT NULL,
	"verified_at" timestamp with time zone,
	"wallet_address" text,
	"wallet_first_seen_at" timestamp with time zone,
	"locale" text,
	"city" text,
	"pro_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_pi_uid_unique" UNIQUE("pi_uid"),
	CONSTRAINT "users_wallet_address_unique" UNIQUE("wallet_address")
);
--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pro_payments" ADD CONSTRAINT "pro_payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_rater_id_users_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scam_checks" ADD CONSTRAINT "scam_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_intent_id_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."intents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_scores" ADD CONSTRAINT "trust_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "intents_seller" ON "intents" USING btree ("seller_id","created_at");--> statement-breakpoint
CREATE INDEX "intents_status" ON "intents" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "listings_seller" ON "listings" USING btree ("seller_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_unsent" ON "notifications" USING btree ("sent_at","created_at");--> statement-breakpoint
CREATE INDEX "scam_checks_hash" ON "scam_checks" USING btree ("content_hash","created_at");--> statement-breakpoint
CREATE INDEX "scam_checks_user" ON "scam_checks" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "trades_seller" ON "trades" USING btree ("seller_id","settled_at");--> statement-breakpoint
CREATE INDEX "trades_buyer" ON "trades" USING btree ("buyer_id","settled_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_lower" ON "users" USING btree (lower("username"));