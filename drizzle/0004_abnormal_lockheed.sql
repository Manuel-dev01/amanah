CREATE TABLE "rate_limits" (
	"key_hash" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scam_checks" ADD COLUMN "tricks" jsonb DEFAULT '[]'::jsonb NOT NULL;