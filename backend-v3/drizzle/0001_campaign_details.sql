ALTER TABLE "campaign_metadata" ADD COLUMN "signer" text;--> statement-breakpoint
ALTER TABLE "campaign_metadata" ADD COLUMN "cover_digest" text;--> statement-breakpoint
ALTER TABLE "campaign_metadata" ADD COLUMN "pending_cover_digest" text;