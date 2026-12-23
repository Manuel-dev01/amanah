CREATE TABLE "wallet_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pi_payment_id" text NOT NULL,
	"amount" numeric(20, 7) NOT NULL,
	"network" "pi_network" NOT NULL,
	"txid" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"linked_at" timestamp with time zone,
	CONSTRAINT "wallet_links_pi_payment_id_unique" UNIQUE("pi_payment_id")
);
--> statement-breakpoint
ALTER TABLE "wallet_links" ADD CONSTRAINT "wallet_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wallet_links_user" ON "wallet_links" USING btree ("user_id");