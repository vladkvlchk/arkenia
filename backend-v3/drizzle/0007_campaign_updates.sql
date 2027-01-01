CREATE TABLE IF NOT EXISTS "campaign_updates" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"campaign" text NOT NULL,
	"signer" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"message" text NOT NULL,
	"signature" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "campaign_updates_campaign_idx" ON "campaign_updates" USING btree ("campaign","id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "campaign_updates_issued_idx" ON "campaign_updates" USING btree ("campaign","signer","issued_at");