CREATE TABLE "agent_payments" (
	"tx_hash" text PRIMARY KEY NOT NULL,
	"payer" text NOT NULL,
	"resource" text NOT NULL,
	"amount" numeric(20, 7) NOT NULL,
	"network" "pi_network" NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pro_renewals" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"sub_id" text NOT NULL,
	"auto_renew" boolean NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"months_left" integer NOT NULL,
	"approved_until" timestamp with time zone NOT NULL,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_anchors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" text NOT NULL,
	"number" integer NOT NULL,
	"root" text NOT NULL,
	"people" integer NOT NULL,
	"txid" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_proofs" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"anchor_id" uuid NOT NULL,
	"record" text NOT NULL,
	"salt" text NOT NULL,
	"path" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pro_renewals" ADD CONSTRAINT "pro_renewals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_proofs" ADD CONSTRAINT "trust_proofs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_proofs" ADD CONSTRAINT "trust_proofs_anchor_id_trust_anchors_id_fk" FOREIGN KEY ("anchor_id") REFERENCES "public"."trust_anchors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "trust_anchors_number" ON "trust_anchors" USING btree ("contract_id","number");