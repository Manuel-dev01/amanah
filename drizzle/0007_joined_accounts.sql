ALTER TABLE "intents" ADD COLUMN "creator_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "person_key" text;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "intents_creator" ON "intents" USING btree ("creator_id","status");--> statement-breakpoint
CREATE INDEX "users_person" ON "users" USING btree ("person_key");--> statement-breakpoint
UPDATE "users" SET "person_key" = encode(sha256(convert_to('amanah-person:' || "pi_uid", 'UTF8')), 'hex') WHERE "deleted_at" IS NULL;
