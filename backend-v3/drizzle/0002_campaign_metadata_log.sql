CREATE TABLE IF NOT EXISTS "campaign_metadata_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"campaign" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"signer" text,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"cover_url" text,
	"message" text,
	"signature" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "campaign_metadata_log_campaign_idx" ON "campaign_metadata_log" USING btree ("campaign","id");--> statement-breakpoint
-- The log begins with the details that are already there.
INSERT INTO "campaign_metadata_log" ("campaign", "at", "issued_at", "signer", "name", "description", "cover_url")
SELECT "campaign", "updated_at", "auth_issued_at", "signer", "name", "description", "cover_url"
FROM "campaign_metadata" ORDER BY "updated_at";